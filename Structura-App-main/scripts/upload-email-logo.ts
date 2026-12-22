/**
 * Uploads the STRUCTURA logo to the public "email-assets" bucket so every email
 * can show it. Run once (and again if the logo changes):
 *   npx tsx scripts/upload-email-logo.ts
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdminClient } from '../server/supabase.ts';

const admin = getSupabaseAdminClient();
if (!admin) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env first.');
const file = path.resolve(process.cwd(), 'public/assets/aistudio/baf75d7a9_structuralogo_6965ea7d.png');
const { error } = await admin.storage
  .from('email-assets')
  .upload('structura-logo.png', fs.readFileSync(file), {
    contentType: 'image/png',
    upsert: true,
    cacheControl: '86400',
  });
if (error) throw new Error(`Logo upload failed: ${error.message}`);
console.log('Logo uploaded:', admin.storage.from('email-assets').getPublicUrl('structura-logo.png').data.publicUrl);
