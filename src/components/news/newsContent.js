// Shared helpers for the rich news article format (mirrors NewsContentService on the backend).
//
// An article body is a JSON array of blocks:
//   { type: 'paragraph', text }
//   { type: 'heading', level: 2 | 3, text }
//   { type: 'quote', text, cite? }
//   { type: 'image', url, caption?, width?, height? }
//   { type: 'embed', url, provider: 'youtube'|'twitter'|'facebook'|'instagram'|'link',
//     preview?: { title, description, image, video, siteName, videoId } }

export const FONT_OPTIONS = [
    { key: 'default', label: 'Default', regular: 'Outfit_400Regular', bold: 'Outfit_700Bold', sample: 'Aa अ' },
    { key: 'hind', label: 'Hind', regular: 'Hind_400Regular', bold: 'Hind_600SemiBold', sample: 'Aa अ' },
    { key: 'mukta', label: 'Mukta', regular: 'Mukta_400Regular', bold: 'Mukta_700Bold', sample: 'Aa अ' },
    { key: 'serif', label: 'Serif', regular: 'NotoSerifDevanagari_400Regular', bold: 'NotoSerifDevanagari_700Bold', sample: 'Aa अ' },
];

export const fontFor = (key) => FONT_OPTIONS.find((f) => f.key === key) || FONT_OPTIONS[0];

const YT_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
const X_STATUS = /(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/i;
const IG_POST = /instagram\.com\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/i;

export const youtubeId = (url = '') => (YT_ID.exec(url) || [])[1] || null;
export const instagramId = (url = '') => (IG_POST.exec(url) || [])[1] || null;

export const detectProvider = (url = '') => {
    if (youtubeId(url)) return 'youtube';
    if (X_STATUS.test(url)) return 'twitter';
    if (/^https?:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.watch|fb\.com)\//i.test(url)) return 'facebook';
    if (instagramId(url)) return 'instagram';
    return 'link';
};

export const isFacebookVideo = (url = '') => /(\/videos\/|\/watch|fb\.watch|\/reel\/|\/share\/v\/)/i.test(url);

export const isHttpUrl = (s = '') => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s.trim());

export const parseBlocks = (json) => {
    if (!json) return null;
    try {
        const arr = typeof json === 'string' ? JSON.parse(json) : json;
        return Array.isArray(arr) && arr.length ? arr : null;
    } catch {
        return null;
    }
};

/** Plain text used for `content` (search, emails, older app versions, share snippets). */
export const blocksToPlainText = (blocks = []) =>
    blocks
        .map((b) => {
            if (b.type === 'paragraph' || b.type === 'heading') return b.text || '';
            if (b.type === 'quote') return b.text ? `“${b.text}”` : '';
            if (b.type === 'image') return b.caption || '';
            if (b.type === 'embed') return b.url || '';
            return '';
        })
        .map((t) => t.trim())
        .filter(Boolean)
        .join('\n\n');

/** Blocks ready to send: trims text and drops empty/unfinished blocks and editor-only fields. */
export const cleanBlocks = (blocks = []) =>
    blocks
        .map(({ id, uploading, localUri, publicId, ...b }) => {
            if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
                const text = (b.text || '').trim();
                if (!text) return null;
                return { ...b, text, ...(b.cite ? { cite: b.cite.trim() } : {}) };
            }
            if (b.type === 'image') return b.url ? { ...b, caption: (b.caption || '').trim() || undefined } : null;
            if (b.type === 'embed') return b.url ? b : null;
            return null;
        })
        .filter(Boolean);
