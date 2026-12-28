import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
  (() => {
    try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; }
    catch { return ''; }
  })();
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com';
const admin = createClient(SUPABASE_URL, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!serviceKey) return reply({ error: 'Push service is not configured.' }, 503);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply({ error: 'Authentication required.' }, 401);
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  const caller = authData?.user;
  if (authError || !caller) return reply({ error: 'Invalid session.' }, 401);

  if (req.method === 'GET') {
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return reply({ error: 'VAPID keys are not configured.' }, 503);
    return reply({ publicKey: VAPID_PUBLIC_KEY });
  }
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return reply({ error: 'VAPID keys are not configured.' }, 503);

  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const input = await req.json();
    let recipientIds: string[] = [];
    let title = 'Pvt App';
    let body = 'You have a new update.';
    let url = './index.html';
    let tag = 'pvt-app-update';

    if (input.type === 'chat_message' && typeof input.message_id === 'string') {
      const { data: message, error } = await admin.from('chat_messages')
        .select('id,room_id,sender_id,body,caption,image_path,audio_path')
        .eq('id', input.message_id).maybeSingle();
      if (error || !message || message.sender_id !== caller.id) return reply({ error: 'Message not found or not owned by caller.' }, 403);
      const { data: members, error: membersError } = await admin.from('room_members')
        .select('user_id').eq('room_id', message.room_id);
      if (membersError) throw membersError;
      const memberIds = (members || []).map((member: { user_id: string }) => member.user_id);
      if (!memberIds.includes(caller.id)) return reply({ error: 'Caller is not a room member.' }, 403);
      recipientIds = memberIds.filter((id: string) => id !== caller.id);
      const { data: sender } = await admin.from('profiles')
        .select('display_name,username').eq('user_id', caller.id).maybeSingle();
      const { data: room } = await admin.from('chat_rooms')
        .select('room_type,group_name').eq('id', message.room_id).maybeSingle();
      title = room?.room_type === 'group' ? (room.group_name || 'Group chat') : (sender?.display_name || sender?.username || 'New message');
      body = message.audio_path ? 'Sent you a voice message' : message.image_path ? 'Sent you a photo' : 'Sent you a message';
      url = './index.html?tab=chat&room=' + encodeURIComponent(message.room_id);
      tag = 'chat-' + message.room_id;
    } else if (input.type === 'friend_request' && typeof input.recipient_username === 'string') {
      const username = input.recipient_username.trim().toLowerCase();
      const { data: recipient, error: recipientError } = await admin.from('profiles')
        .select('user_id').eq('username', username).maybeSingle();
      if (recipientError || !recipient) return reply({ error: 'Recipient not found.' }, 404);
      const { data: request, error: requestError } = await admin.from('friend_requests')
        .select('id').eq('sender_id', caller.id).eq('receiver_id', recipient.user_id).eq('status', 'pending').maybeSingle();
      if (requestError || !request) return reply({ error: 'Pending friend request not found.' }, 403);
      recipientIds = [recipient.user_id];
      const { data: sender } = await admin.from('profiles')
        .select('display_name,username').eq('user_id', caller.id).maybeSingle();
      title = 'New friend request';
      body = (sender?.display_name || sender?.username || 'Someone') + ' sent you a friend request';
      url = './index.html?tab=social&view=requests';
      tag = 'friend-' + caller.id;
    } else {
      return reply({ error: 'Unsupported notification event.' }, 400);
    }

    if (!recipientIds.length) return reply({ ok: true, sent: 0 });
    const { data: subscriptions, error: subscriptionError } = await admin.from('push_subscriptions')
      .select('user_id,endpoint,p256dh,auth').in('user_id', recipientIds);
    if (subscriptionError) throw subscriptionError;

    const results = await Promise.allSettled((subscriptions || []).map(async (sub: { endpoint: string; p256dh: string; auth: string }) => {
      const subscription = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
      try {
        await webpush.sendNotification(subscription, JSON.stringify({ title, body, url, tag }), { TTL: 90 });
        return true;
      } catch (error) {
        const statusCode = (error as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        }
        throw error;
      }
    }));
    const sent = results.filter(result => result.status === 'fulfilled').length;
    return reply({ ok: true, sent, attempted: results.length });
  } catch (error) {
    console.error('push-notify:', error);
    return reply({ error: error instanceof Error ? error.message : 'Push notification failed.' }, 500);
  }
});
