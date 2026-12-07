import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  getAuthenticatedUser,
  getServiceClient,
  hmacSha256Hex,
  timingSafeEqualHex,
} from '../_shared/supabase.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return errorResponse('Unauthorized', 401);

    const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!razorpayKeySecret) {
      return errorResponse('Razorpay secret is not configured', 500);
    }

    const {
      order_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = await req.json();

    if (!order_id || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return errorResponse('Missing Razorpay payment verification fields');
    }

    // 1. Verify HMAC SHA256 signature on server
    const expectedSignature = await hmacSha256Hex(
      razorpayKeySecret,
      `${razorpay_order_id}|${razorpay_payment_id}`,
    );

    if (!timingSafeEqualHex(expectedSignature, String(razorpay_signature).toLowerCase())) {
      return errorResponse('Invalid payment signature verification failed', 400);
    }

    const supabase = getServiceClient();

    // 2. Fetch order & payment
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', order_id)
      .eq('user_id', user.id)
      .single();

    if (orderErr || !order) return errorResponse('Order not found', 404);

    if (order.payment_status === 'paid') {
      return jsonResponse({
        verified: true,
        order_id: order.id,
        order_number: order.order_number,
        payment_status: 'paid',
        order_status: order.order_status,
      });
    }

    // 3. Decrement stock for order items
    const { data: items } = await supabase
      .from('order_items')
      .select('product_id, quantity')
      .eq('order_id', order.id);

    if (items) {
      for (const item of items) {
        if (!item.product_id) continue;
        const { data: prod } = await supabase
          .from('products')
          .select('stock_quantity')
          .eq('id', item.product_id)
          .single();
        if (prod) {
          const nextStock = Math.max(0, Number(prod.stock_quantity) - Number(item.quantity));
          await supabase
            .from('products')
            .update({ stock_quantity: nextStock })
            .eq('id', item.product_id);
        }
      }
    }

    // 4. Update payment & order
    await supabase
      .from('payments')
      .update({
        gateway_payment_id: razorpay_payment_id,
        gateway_signature: razorpay_signature,
        status: 'paid',
      })
      .eq('order_id', order.id)
      .eq('gateway_order_id', razorpay_order_id);

    await supabase
      .from('orders')
      .update({
        payment_status: 'paid',
        order_status: 'confirmed',
      })
      .eq('id', order.id);

    await supabase.from('order_status_history').insert({
      order_id: order.id,
      status: 'confirmed',
      note: `Payment verified (${razorpay_payment_id})`,
      changed_by: user.id,
    });

    // 5. Clear user cart
    await supabase.from('cart_items').delete().eq('user_id', user.id);

    return jsonResponse({
      verified: true,
      order_id: order.id,
      order_number: order.order_number,
      payment_status: 'paid',
      order_status: 'confirmed',
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500);
  }
});
