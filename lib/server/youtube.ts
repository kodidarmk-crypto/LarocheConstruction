import { getSupabaseAdmin } from '@/lib/server/supabase';

const API = 'https://www.googleapis.com/youtube/v3';

type YouTubeJson = { items?: Array<Record<string, unknown>>; nextPageToken?: string };

async function youtubeGet(path: string, params: Record<string, string>, revalidate = 900) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error('YouTube API is not configured.');
  const url = new URL(`${API}/${path}`);
  Object.entries({ ...params, key }).forEach(([name, value]) => url.searchParams.set(name, value));
  const response = await fetch(url, { next: { revalidate }, redirect: 'error' });
  if (!response.ok) throw new Error(`YouTube API returned ${response.status}.`);
  return response.json() as Promise<YouTubeJson>;
}

async function getYouTubeVideos() {
  const { data: configuredChannel } = await getSupabaseAdmin().from('site_settings')
    .select('value').eq('key', 'youtube_channel').maybeSingle();
  const channelSettings = configuredChannel?.value as Record<string, unknown> | null;
  const channelId = String(channelSettings?.id || process.env.YOUTUBE_CHANNEL_ID || '');
  if (!channelId) throw new Error('YouTube channel is not configured.');
  const channel = await youtubeGet('channels', {
    part: 'contentDetails', id: channelId,
    fields: 'items(contentDetails(relatedPlaylists(uploads)))',
  });
  const uploads = (((channel.items?.[0]?.contentDetails as Record<string, unknown> | undefined)?.relatedPlaylists as Record<string, string> | undefined)?.uploads);
  if (!uploads) return [];
  const playlist = await youtubeGet('playlistItems', {
    part: 'snippet,contentDetails', playlistId: uploads, maxResults: '50',
    fields: 'items(contentDetails(videoId,videoPublishedAt),snippet(title,thumbnails,position))',
  });
  const videos = (playlist.items || []).map((item) => {
    const content = item.contentDetails as Record<string, unknown> | undefined;
    const snippet = item.snippet as Record<string, unknown> | undefined;
    const thumbs = snippet?.thumbnails as Record<string, { url?: string }> | undefined;
    const id = String(content?.videoId || '');
    return {
      id,
      youtube_id: id,
      title: String(snippet?.title || ''),
      description: '',
      published_at: String(content?.videoPublishedAt || ''),
      publishedAt: String(content?.videoPublishedAt || ''),
      thumbnail: thumbs?.high?.url || thumbs?.medium?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      status: 'published',
      views: 0,
    };
  }).filter((video) => /^[A-Za-z0-9_-]{6,20}$/.test(video.id));

  const ids = videos.map((video) => video.id).slice(0, 50);
  if (ids.length) {
    try {
      const details = await youtubeGet('videos', {
        part: 'statistics', id: ids.join(','), fields: 'items(id,statistics(viewCount))',
      });
      const viewsById = new Map((details.items || []).map((item) => [
        String(item.id), Number((item.statistics as Record<string, string> | undefined)?.viewCount || 0),
      ]));
      for (const video of videos) video.views = viewsById.get(video.id) || 0;
    } catch {
      // Metadata is still usable when the optional view-count lookup fails.
    }
  }
  return videos;
}

export async function listPublicVideos() {
  try {
    return await getYouTubeVideos();
  } catch {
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
}
