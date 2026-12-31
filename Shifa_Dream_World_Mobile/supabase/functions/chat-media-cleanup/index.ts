import { createClient } from 'npm:@supabase/supabase-js@2';
import { extractBearerToken } from './auth.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default || ''; }
  catch { return ''; }
})();
const admin = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
}) : null;

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

function constantTimeEqual(a: string, b: string) {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  if (!admin || !serviceKey) return reply({ error: 'Cleanup worker is not configured.' }, 503);

  const token = extractBearerToken(req.headers.get('Authorization'));
  if (!token || !constantTimeEqual(token, serviceKey)) {
    return reply({ error: 'Service authentication required.' }, 401);
  }

  let limit = 25;
  try {
    const input = await req.json();
    if (input?.limit !== undefined) {
      if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
        return reply({ error: 'limit must be an integer from 1 to 100.' }, 400);
      }
      limit = input.limit;
    }
  } catch {
    // An empty request body is valid; use the safe default batch size.
  }

  const { data: jobs, error: claimError } = await admin.rpc('claim_chat_media_cleanup_jobs', { p_limit: limit });
  if (claimError) {
    console.error('chat-media-cleanup claim failed:', claimError.message);
    return reply({ error: 'Could not claim cleanup jobs.' }, 500);
  }

  let processed = 0;
  let failed = 0;
  for (const job of jobs || []) {
    const allowedBucket = ['chat-images', 'chat-audio', 'chat-files'].includes(job.bucket_id);
    const safeRoomPrefix = typeof job.room_id === 'string' && typeof job.object_path === 'string'
      && job.object_path.startsWith(job.room_id + '/')
      && !job.object_path.includes('..')
      && !job.object_path.startsWith('/');
    if (!allowedBucket || !safeRoomPrefix) {
      failed++;
      const reason = 'Rejected invalid bucket or room-scoped object path.';
      const { error: recordError } = await admin.from('chat_media_cleanup_queue').update({
        last_error: reason,
        claimed_at: null,
        failed_permanently_at: job.attempts >= 10 ? new Date().toISOString() : null
      }).eq('id', job.id).is('processed_at', null);
      if (recordError) console.error('Could not record invalid cleanup job:', recordError.message);
      continue;
    }

    const { error: storageError } = await admin.storage.from(job.bucket_id).remove([job.object_path]);
    if (storageError) {
      failed++;
      const { error: recordError } = await admin.from('chat_media_cleanup_queue').update({
        last_error: storageError.message.slice(0, 1000),
        claimed_at: null,
        failed_permanently_at: job.attempts >= 10 ? new Date().toISOString() : null
      }).eq('id', job.id).is('processed_at', null);
      if (recordError) console.error('Could not record storage cleanup failure:', recordError.message);
      continue;
    }

    // Remove the attachment metadata only after the corresponding Storage
    // object has been removed successfully. This also completes moderator cleanup.
    if (job.bucket_id === 'chat-files') {
      const { error: metadataError } = await admin.from('chat_message_attachments')
        .delete()
        .eq('room_id', job.room_id)
        .eq('message_id', job.message_id)
        .eq('file_path', job.object_path);
      if (metadataError) {
        failed++;
        const { error: recordError } = await admin.from('chat_media_cleanup_queue').update({
          last_error: metadataError.message.slice(0, 1000),
          claimed_at: null,
          failed_permanently_at: job.attempts >= 10 ? new Date().toISOString() : null
        }).eq('id', job.id).is('processed_at', null);
        if (recordError) console.error('Could not record attachment metadata cleanup failure:', recordError.message);
        continue;
      }
    }

    const { error: completeError } = await admin.from('chat_media_cleanup_queue').update({
      processed_at: new Date().toISOString(),
      claimed_at: null,
      last_error: null
    }).eq('id', job.id).is('processed_at', null);
    if (completeError) {
      failed++;
      console.error('Object removed but queue completion update failed:', completeError.message);
    } else {
      processed++;
    }
  }

  return reply({ ok: true, claimed: (jobs || []).length, processed, failed });
});
