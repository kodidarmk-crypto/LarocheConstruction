import { getSupabaseAdmin } from '@/lib/server/supabase';

const YOUTUBE_FEED = 'https://www.youtube.com/feeds/videos.xml';

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const point = Number.parseInt(code, 10);
      return point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&')
    .trim();
}

function readFeedTag(entry: string, name: string) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = entry.match(new RegExp(`<${escapedName}\\b[^>]*>([\\s\\S]*?)<\\/${escapedName}\\s*>`, 'i'));
  return match ? decodeXml(match[1]) : '';
}

async function getChannelId() {
  const environmentId = process.env.YOUTUBE_CHANNEL_ID?.trim();
  if (environmentId) return environmentId;

  const { data, error } = await getSupabaseAdmin().from('site_settings')
    .select('value').eq('key', 'youtube_channel').maybeSingle();
  if (error) throw new Error('YouTube channel settings are unavailable.');
  const settings = data?.value as Record<string, unknown> | null;
  const channelId = String(settings?.id || '').trim();
  if (!channelId) throw new Error('YouTube channel is not configured.');
  return channelId;
}

async function getYouTubeVideos(channelId: string) {
  const url = new URL(YOUTUBE_FEED);
  url.searchParams.set('channel_id', channelId);
  const response = await fetch(url, {
    next: { revalidate: 300 },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`YouTube feed returned ${response.status}.`);
  const xml = await response.text();
  if (xml.length > 1_000_000) throw new Error('YouTube feed response is too large.');

  return [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)]
    .map(([, entry]) => {
      const id = readFeedTag(entry, 'yt:videoId');
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
      return {
        id,
        youtube_id: id,
        title: readFeedTag(entry, 'title'),
        description: '',
        published_at: readFeedTag(entry, 'published'),
        publishedAt: readFeedTag(entry, 'published'),
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        status: 'published',
        views: null,
      };
    })
    .filter((video) => video !== null);
}

async function listDatabaseVideos() {
  const { data, error } = await getSupabaseAdmin().from('public_videos')
    .select('youtube_id,title,description,published_at,views,status')
    .order('published_at', { ascending: false })
    .limit(50);
  if (error) throw new Error('Video catalogue is unavailable.');
  return (data || []).map((item) => ({
    ...item,
    id: item.youtube_id,
    publishedAt: item.published_at,
    thumbnail: `https://i.ytimg.com/vi/${item.youtube_id}/hqdefault.jpg`,
  }));
}

export async function listPublicVideos() {
  let channelId: string;
  try {
    channelId = await getChannelId();
  } catch (error) {
    if (error instanceof Error && error.message === 'YouTube channel is not configured.') {
      return listDatabaseVideos();
    }
    throw error;
  }
  return getYouTubeVideos(channelId);
}
