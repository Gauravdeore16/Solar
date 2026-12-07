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

    const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!razorpayKeyId || !razorpayKeySecret) {
      return errorResponse('Razorpay credentials are not configured on the server', 500);
    }

    const { address_id, payment_method = 'UPI', notes = '' } = await req.json();
    if (!address_id) return errorResponse('Delivery address is required');

    const allowedOnlineMethods = ['UPI', 'CARD', 'NETBANKING', 'RAZORPAY'];
    const normalizedMethod = allowedOnlineMethods.includes(String(payment_method).toUpperCase())
      ? String(payment_method).toUpperCase()
      : 'RAZORPAY';

    const supabase = getServiceClient();

    // 1. Validate address
    const { data: addr, error: addrErr } = await supabase
      .from('addresses')
      .select('*')
      .eq('id', address_id)
      .eq('user_id', user.id)
      .single();

    if (addrErr || !addr) return errorResponse('Invalid delivery address');

    // 2. Load cart & compute authoritative totals from database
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
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    discountTotal = Number(discountTotal.toFixed(2));
    const deliveryCharge = calculateDeliveryCharge(subtotal);
    const totalAmount = Number((subtotal + deliveryCharge).toFixed(2));
    const amountPaise = Math.round(totalAmount * 100);
    const orderNumber = generateOrderNumber();

    // 3. Create pending order in Supabase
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
        payment_method: normalizedMethod,
        payment_status: 'pending',
        order_status: 'pending',
        notes,
      })
      .select()
      .single();

    if (orderErr || !order) {
      return errorResponse(orderErr?.message || 'Failed to create pending order', 500);
    }

    await supabase.from('order_items').insert(
      orderItemsPayload.map((item) => ({ ...item, order_id: order.id })),
    );

    // 4. Create Razorpay Order via Razorpay Orders API
    const rzpAuth = btoa(`${razorpayKeyId}:${razorpayKeySecret}`);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${rzpAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: orderNumber,
        notes: {
          supabase_order_id: order.id,
          user_id: user.id,
          preferred_method: normalizedMethod,
        },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      await supabase.from('orders').delete().eq('id', order.id);
      return errorResponse(rzpData?.error?.description || 'Failed to create Razorpay order', 502);
    }

    // 5. Save payment record & initial history
    await supabase.from('payments').insert({
      order_id: order.id,
      user_id: user.id,
      payment_method: normalizedMethod,
      gateway: 'razorpay',
      gateway_order_id: rzpData.id,
      amount: totalAmount,
      currency: 'INR',
      status: 'pending',
      metadata: { razorpay_order: rzpData },
    });

    await supabase.from('order_status_history').insert({
      order_id: order.id,
      status: 'pending',
      note: `Awaiting ${normalizedMethod} payment via Razorpay`,
      changed_by: user.id,
    });

    return jsonResponse({
      order_id: order.id,
      order_number: order.order_number,
      razorpay_order_id: rzpData.id,
      amount: amountPaise,
      total_amount: totalAmount,
      currency: 'INR',
      key_id: razorpayKeyId,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500);
  }
});
