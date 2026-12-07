import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient, hmacSha256Hex, timingSafeEqualHex } from '../_shared/supabase.ts';

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405);
  }

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return errorResponse('Webhook secret not configured', 500);
    }

    const signature = req.headers.get('x-razorpay-signature');
    if (!signature) return errorResponse('Missing webhook signature', 400);

    const rawBody = await req.text();
    const expected = await hmacSha256Hex(webhookSecret, rawBody);

    if (!timingSafeEqualHex(expected, signature.toLowerCase())) {
      return errorResponse('Invalid webhook signature', 401);
    }

    const event = JSON.parse(rawBody);
    const eventType = event.event as string;
    const paymentEntity = event?.payload?.payment?.entity;

    if (!paymentEntity?.order_id) {
      return jsonResponse({ received: true, ignored: true });
    }

    const supabase = getServiceClient();
    const gatewayOrderId = paymentEntity.order_id as string;
    const gatewayPaymentId = paymentEntity.id as string;

    const { data: payment } = await supabase
      .from('payments')
      .select('*, order:orders(*)')
      .eq('gateway_order_id', gatewayOrderId)
      .single();

    if (!payment) {
      return jsonResponse({ received: true, unmatched: true });
    }

    const order = Array.isArray(payment.order) ? payment.order[0] : payment.order;

    if (eventType === 'payment.captured') {
      if (payment.status !== 'paid') {
        await supabase
          .from('payments')
          .update({
            status: 'paid',
            gateway_payment_id: gatewayPaymentId,
            metadata: { ...payment.metadata, webhook_event: event },
          })
          .eq('id', payment.id);

        if (order && order.payment_status !== 'paid') {
          await supabase
            .from('orders')
            .update({
              payment_status: 'paid',
              order_status: order.order_status === 'pending' ? 'confirmed' : order.order_status,
            })
            .eq('id', order.id);

          await supabase.from('order_status_history').insert({
            order_id: order.id,
            status: 'confirmed',
            note: `Payment confirmed via Razorpay webhook (${gatewayPaymentId})`,
          });

          // Ensure cart cleared if user closed window right after paying
          await supabase.from('cart_items').delete().eq('user_id', order.user_id);
        }
      }
    } else if (eventType === 'payment.failed') {
      if (payment.status === 'pending') {
        await supabase
          .from('payments')
          .update({
            status: 'failed',
            gateway_payment_id: gatewayPaymentId,
            metadata: { ...payment.metadata, webhook_event: event },
          })
          .eq('id', payment.id);

        if (order && order.payment_status === 'pending') {
          await supabase
            .from('orders')
            .update({ payment_status: 'failed' })
            .eq('id', order.id);

          await supabase.from('order_status_history').insert({
            order_id: order.id,
            status: order.order_status,
            note: `Payment failed (${paymentEntity.error_description || 'Gateway declined'})`,
          });
        }
      }
    }

    return jsonResponse({ received: true, event: eventType });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Webhook processing failed', 500);
  }
});
