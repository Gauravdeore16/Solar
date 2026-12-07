import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return errorResponse('Unauthorized', 401);

    const { order_id, reason = 'Cancelled by customer' } = await req.json();
    if (!order_id) return errorResponse('Order ID is required');

    const supabase = getServiceClient();

    const { data: roleRow } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .single();

    const isStaff = roleRow && ['staff', 'admin'].includes(roleRow.role);

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', order_id)
      .single();

    if (orderErr || !order) return errorResponse('Order not found', 404);
    if (order.user_id !== user.id && !isStaff) {
      return errorResponse('Forbidden', 403);
    }

    if (['shipped', 'delivered', 'cancelled'].includes(order.order_status)) {
      return errorResponse(`Orders in "${order.order_status}" status cannot be cancelled`);
    }

    // Restore stock if stock was deducted
    if (order.payment_method === 'COD' || order.payment_status === 'paid') {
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
            await supabase
              .from('products')
              .update({ stock_quantity: Number(prod.stock_quantity) + Number(item.quantity) })
              .eq('id', item.product_id);
          }
        }
      }
    }

    const nextPaymentStatus = order.payment_status === 'paid' ? 'refund_pending' : order.payment_status;

    await supabase
      .from('orders')
      .update({
        order_status: 'cancelled',
        payment_status: nextPaymentStatus,
        cancellation_reason: reason,
      })
      .eq('id', order.id);

    await supabase
      .from('payments')
      .update({ status: nextPaymentStatus })
      .eq('order_id', order.id);

    await supabase.from('order_status_history').insert({
      order_id: order.id,
      status: 'cancelled',
      note: reason,
      changed_by: user.id,
    });

    return jsonResponse({
      order_id: order.id,
      order_status: 'cancelled',
      payment_status: nextPaymentStatus,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500);
  }
});
