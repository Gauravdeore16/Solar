import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  calculateDeliveryCharge,
  generateOrderNumber,
  getAuthenticatedUser,
  getServiceClient,
} from '../_shared/supabase.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return errorResponse('Unauthorized', 401);

    const { address_id, notes = '' } = await req.json();
    if (!address_id) return errorResponse('Delivery address is required');

    const supabase = getServiceClient();

    // 1. Validate address ownership
    const { data: addr, error: addrErr } = await supabase
      .from('addresses')
      .select('*')
      .eq('id', address_id)
      .eq('user_id', user.id)
      .single();

    if (addrErr || !addr) return errorResponse('Invalid delivery address');

    // 2. Load cart items with live product prices & stock
    const { data: cartItems, error: cartErr } = await supabase
      .from('cart_items')
      .select('id, quantity, product:products(*)')
      .eq('user_id', user.id);

    if (cartErr || !cartItems || cartItems.length === 0) {
      return errorResponse('Your shopping cart is empty');
    }

    let subtotal = 0;
    let discountTotal = 0;
    const orderItemsPayload: Record<string, unknown>[] = [];

    for (const row of cartItems) {
      const product = Array.isArray(row.product) ? row.product[0] : row.product;
      if (!product || !product.is_active) {
        return errorResponse('One or more items in your cart are unavailable');
      }
      if (product.stock_quantity < row.quantity) {
        return errorResponse(`Insufficient stock for ${product.name} (Available: ${product.stock_quantity})`);
      }

      const price = Number(product.price);
      const discPct = Number(product.discount_percent || 0);
      const unitFinal = Number((price * (1 - discPct / 100)).toFixed(2));
      const lineTotal = Number((unitFinal * row.quantity).toFixed(2));

      subtotal += lineTotal;
      discountTotal += Number(((price - unitFinal) * row.quantity).toFixed(2));

      orderItemsPayload.push({
        product_id: product.id,
        product_name: product.name,
        product_sku: product.sku,
        product_image: product.image_url,
        unit_price: price,
        discount_percent: discPct,
        final_unit_price: unitFinal,
        quantity: row.quantity,
        line_total: lineTotal,
        current_stock: product.stock_quantity,
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    discountTotal = Number(discountTotal.toFixed(2));
    const deliveryCharge = calculateDeliveryCharge(subtotal);
    const totalAmount = Number((subtotal + deliveryCharge).toFixed(2));
    const orderNumber = generateOrderNumber();

    // 3. Create order
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        user_id: user.id,
        address_id: addr.id,
        shipping_address: {
          label: addr.label,
          recipient_name: addr.recipient_name,
          phone: addr.phone,
          address_line1: addr.address_line1,
          address_line2: addr.address_line2,
          city: addr.city,
          state: addr.state,
          postal_code: addr.postal_code,
          country: addr.country,
        },
        subtotal,
        delivery_charge: deliveryCharge,
        discount_total: discountTotal,
        total_amount: totalAmount,
        payment_method: 'COD',
        payment_status: 'pending',
        order_status: 'confirmed',
        notes,
      })
      .select()
      .single();

    if (orderErr || !order) {
      return errorResponse(orderErr?.message || 'Failed to create order', 500);
    }

    // 4. Insert order_items & decrement stock
    const itemsToInsert = orderItemsPayload.map(({ current_stock: _, ...rest }) => ({
      ...rest,
      order_id: order.id,
    }));
    await supabase.from('order_items').insert(itemsToInsert);

    for (const item of orderItemsPayload) {
      await supabase
        .from('products')
        .update({ stock_quantity: Number(item.current_stock) - Number(item.quantity) })
        .eq('id', item.product_id);
    }

    // 5. Payment & status history
    await supabase.from('payments').insert({
      order_id: order.id,
      user_id: user.id,
      payment_method: 'COD',
      gateway: 'cod',
      amount: totalAmount,
      currency: 'INR',
      status: 'pending',
    });

    await supabase.from('order_status_history').insert({
      order_id: order.id,
      status: 'confirmed',
      note: 'COD order placed and confirmed',
      changed_by: user.id,
    });

    // 6. Clear cart
    await supabase.from('cart_items').delete().eq('user_id', user.id);

    return jsonResponse({
      order_id: order.id,
      order_number: order.order_number,
      total_amount: order.total_amount,
      payment_method: 'COD',
      payment_status: 'pending',
      order_status: 'confirmed',
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500);
  }
});
