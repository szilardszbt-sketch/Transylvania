import { marked, Renderer } from 'marked';
import { WordPressPost } from '../types';
import { slugify } from '../utils/slug';

export interface MarkdownBlogPost extends WordPressPost {
  source: 'markdown';
  contentMarkdown: string;
  shortSlug: string;
}

/**
 * Destination reference interface for cross-linking
 */
export interface DestinationRef {
  slug: string;
  name?: string;
  romanianName?: string;
  hungarianName?: string;
  regionId?: string;
  regionName?: string;
  gatewayCityId?: string;
  nearbyDestinationIds?: string[];
  categoryIds?: string[];
}

/**
 * Escapes HTML special characters for safe text/attribute insertion.
 */
function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalizes media/upload paths saved by Decap CMS or Markdown editors.
 * Ensures media_folder ("public/uploads") and public_folder ("/uploads")
 * always resolve to valid root-relative "/uploads/..." URLs.
 */
export function normalizeMediaPath(rawPath?: string): string {
  if (!rawPath || typeof rawPath !== 'string') return '';
  let clean = rawPath.trim();
  if (!clean) return '';

  // Strip accidental surrounding quotes
  if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
    clean = clean.slice(1, -1).trim();
  }
  if (!clean) return '';

  // Leave absolute external URLs and data URIs intact
  if (/^(https?:\/\/|data:)/i.test(clean)) {
    return clean;
  }

  // Strip leading "./"
  clean = clean.replace(/^\.\//, '');

  // If Decap or manual markdown included "public/uploads/...", strip "public"
  if (/^\/?public\/uploads\//i.test(clean)) {
    clean = clean.replace(/^\/?public/i, '');
  }

  // Ensure "uploads/..." starts with "/"
  if (/^uploads\//i.test(clean)) {
    clean = `/${clean}`;
  } else if (!clean.startsWith('/')) {
    clean = `/${clean}`;
  }

  // Safely encode spaces or unencoded special characters in the path without double-encoding
  try {
    const decoded = decodeURI(clean);
    return encodeURI(decoded);
  } catch {
    return clean.replace(/\s+/g, '%20');
  }
}

/**
 * Strips stray leading/trailing quote characters (from wrapped YAML strings or manual entry)
 * without corrupting intentional inner quotes.
 */
export function sanitizePostTitle(rawTitle?: string): string {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  let title = rawTitle.replace(/\s+/g, ' ').trim();
  if (!title) return '';

  // Repeatedly unwrap matching outer straight or curly quotes
  let changed = true;
  while (changed && title.length >= 2) {
    changed = false;
    if (
      (title.startsWith('"') && title.endsWith('"')) ||
      (title.startsWith("'") && title.endsWith("'")) ||
      (title.startsWith('“') && title.endsWith('”'))
    ) {
      title = title.slice(1, -1).trim();
      changed = true;
    }
  }

  // Strip unmatched stray leading or trailing straight/curly quote
  if ((title.startsWith('"') || title.startsWith('“')) && !title.slice(1).includes('"') && !title.slice(1).includes('”')) {
    title = title.slice(1).trim();
  }
  if ((title.endsWith('"') || title.endsWith('”')) && !title.slice(0, -1).includes('"') && !title.slice(0, -1).includes('“')) {
    title = title.slice(0, -1).trim();
  }

  return title;
}

/**
 * Extracts the first valid image src (and optional explicit credit) from rendered HTML as a hero fallback.
 */
function extractFirstImageFromRenderedHtml(html: string): { src: string; credit?: string } {
  if (!html || typeof html !== 'string') return { src: '' };
  const match = html.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (!match || !match[1]) return { src: '' };
  const src = normalizeMediaPath(match[1]);
  const creditMatch = match[0].match(/data-credit=["']([^"']+)["']/i);
  const credit = creditMatch && creditMatch[1] ? creditMatch[1].trim() : undefined;
  return { src, credit };
}

/**
 * Creates a marked Renderer that renders real <img> tags with normalized paths,
 * shows a styled credit badge ONLY when a Markdown image title (`![alt](url "Credit")`)
 * is explicitly provided, and shows the fallback box ONLY if an image is missing or fails to load.
 */
function createMarkdownRenderer(): Renderer {
  const renderer = new Renderer();

  renderer.image = function({ href, title, text }) {
    const safeHref = normalizeMediaPath(href || '');
    const rawAlt = typeof text === 'string' ? text.trim() : '';
    const safeAlt = rawAlt || 'Transylvania field photograph';
    const creditText = typeof title === 'string' ? title.trim() : '';
    const dataCreditAttr = creditText ? ` data-credit="${escapeHtml(creditText)}"` : '';

    if (!safeHref) {
      return `<div class="bg-[#FAF8F5] border border-[#E5DFD4] rounded-xl p-5 text-center space-y-1 my-6">
        <div class="w-8 h-8 mx-auto rounded-full bg-[#EFECE6] text-[#717A70] flex items-center justify-center text-xs font-mono">📷</div>
        <p class="text-xs font-editorial italic text-[#5D665B]">${escapeHtml(safeAlt)}</p>
        <span class="inline-block text-[10px] uppercase tracking-wider text-[#869187] font-sans">Photograph unavailable</span>
      </div>`;
    }

    const creditOverlayHtml = creditText
      ? `<div data-photo-credit="true" class="z-10 pointer-events-none absolute top-2 right-2">
          <span class="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium tracking-wide text-white/90 bg-black/65 hover:bg-black/80 backdrop-blur-md px-2 py-0.5 rounded shadow-sm transition-colors border border-white/10 max-w-[92%] truncate pointer-events-auto" title="${escapeHtml(creditText)}">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 text-white/70 flex-shrink-0" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
            <span class="truncate">${escapeHtml(creditText)}</span>
          </span>
        </div>`
      : '';

    return `<figure data-markdown-figure="true" class="my-6">
      <div class="relative overflow-hidden rounded-xl shadow-md bg-[#EAE5DC]">
        <img src="${escapeHtml(safeHref)}" alt="${escapeHtml(safeAlt)}"${dataCreditAttr} loading="lazy" decoding="async" class="w-full max-h-[520px] object-cover block transition-opacity duration-300" onerror="this.onerror=null; this.style.display='none'; var credit=this.parentElement&&this.parentElement.querySelector('[data-photo-credit]'); if(credit) credit.style.display='none'; var wrap=this.parentElement; if(wrap&&wrap.nextElementSibling) wrap.nextElementSibling.classList.remove('hidden');" />
        ${creditOverlayHtml}
      </div>
      <div class="hidden bg-[#FAF8F5] border border-[#E5DFD4] rounded-xl p-5 text-center space-y-1 my-4">
        <div class="w-8 h-8 mx-auto rounded-full bg-[#EFECE6] text-[#717A70] flex items-center justify-center text-xs font-mono">📷</div>
        <p class="text-xs font-editorial italic text-[#5D665B]">${escapeHtml(safeAlt)}</p>
        <span class="inline-block text-[10px] uppercase tracking-wider text-[#869187] font-sans">Photograph archive reference</span>
      </div>
      ${rawAlt ? `<figcaption class="mt-2 text-center text-xs text-[#5D665B] font-editorial italic">${escapeHtml(rawAlt)}</figcaption>` : ''}
    </figure>`;
  };

  renderer.link = function({ href, title, text }) {
    const safeHref = href || '#';
    const isExternal = safeHref.startsWith('http://') || safeHref.startsWith('https://');
    const rel = isExternal ? ' rel="noopener noreferrer" target="_blank"' : '';
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return `<a href="${escapeHtml(safeHref)}"${titleAttr}${rel} class="text-[#2D5A38] underline font-medium hover:text-[#1B3322] transition-colors">${text}</a>`;
  };

  return renderer;
}

/**
 * Unescapes double-quoted YAML scalar escape sequences.
 */
function unescapeYamlDoubleQuoted(str: string): string {
  return str
    .replace(/\\"/g, '"')
    .replace(/\\n/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\\\/g, '\\')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses YAML frontmatter from a markdown string.
 * Handles UTF-8 BOM, multi-line quoted strings (e.g. Decap CMS wrapped titles),
 * multiline folded/literal scalars (>- and |), lists (including wrapped list items),
 * and missing closing delimiters safely.
 */
function parseFrontmatterAndBody(raw: string): {
  frontmatter: Record<string, any>;
  body: string;
} {
  const frontmatter: Record<string, any> = {};
  if (!raw || typeof raw !== 'string') {
    return { frontmatter, body: '' };
  }

  // Remove potential UTF-8 Byte Order Mark (BOM)
  const cleanRaw = raw.replace(/^\uFEFF/, '').trimStart();
  let body = cleanRaw;

  try {
    // Check for standard frontmatter block starting with ---
    const match = cleanRaw.match(/^---\s*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)\s*\r?\n?([\s\S]*)$/);
    if (match) {
      const rawYaml = match[1];
      body = (match[2] || '').trim();

      const lines = rawYaml.split(/\r?\n/);
      let currentKey = '';
      let isList = false;
      let isMultilineScalar = false;
      let multilineQuoteType: '"' | "'" | null = null;
      let multilineBuffer: string[] = [];

      const flushScalar = () => {
        if (currentKey && isMultilineScalar) {
          let joined = multilineBuffer.join(' ').trim();
          if (multilineQuoteType === '"') {
            if (joined.startsWith('"')) joined = joined.slice(1);
            if (joined.endsWith('"') && !joined.endsWith('\\"')) joined = joined.slice(0, -1);
            joined = unescapeYamlDoubleQuoted(joined);
          } else if (multilineQuoteType === "'") {
            if (joined.startsWith("'")) joined = joined.slice(1);
            if (joined.endsWith("'")) joined = joined.slice(0, -1);
            joined = joined.replace(/''/g, "'").replace(/\s+/g, ' ').trim();
          }
          frontmatter[currentKey] = joined;
          multilineBuffer = [];
          isMultilineScalar = false;
          multilineQuoteType = null;
        }
      };

      for (const rawLine of lines) {
        const line = rawLine.replace(/\s+$/, '');
        const trimmed = line.trim();

        if (!trimmed) {
          if (isMultilineScalar && multilineQuoteType === null && multilineBuffer.length > 0) {
            // Preserve paragraph break spacing inside folded block scalars
            multilineBuffer.push('');
          }
          continue;
        }
        if (trimmed.startsWith('#') && !isMultilineScalar && !(isList && /^\s{2,}/.test(rawLine))) continue;

        // Continuation of a multi-line quoted string or block scalar
        if (isMultilineScalar && (/^\s+/.test(rawLine) || multilineQuoteType !== null)) {
          if (multilineQuoteType === '"') {
            multilineBuffer.push(trimmed);
            // Check if this continuation line closes the double-quoted string
            if (trimmed.endsWith('"') && !trimmed.endsWith('\\"')) {
              flushScalar();
            }
            continue;
          } else if (multilineQuoteType === "'") {
            multilineBuffer.push(trimmed);
            if (trimmed.endsWith("'") && !trimmed.endsWith("''")) {
              flushScalar();
            }
            continue;
          } else if (rawLine.startsWith('  ') || rawLine.startsWith('\t')) {
            multilineBuffer.push(trimmed);
            continue;
          } else {
            flushScalar();
          }
        } else if (isMultilineScalar) {
          flushScalar();
        }

        // Check for list item (- item) under a key
        if (trimmed.startsWith('- ') && currentKey && isList) {
          let item = trimmed.substring(2).trim();
          if ((item.startsWith('"') && item.endsWith('"')) || (item.startsWith("'") && item.endsWith("'"))) {
            item = item.slice(1, -1);
          }
          if (item.endsWith('\\')) {
            item = item.slice(0, -1).trim();
          }
          if (item) {
            if (!Array.isArray(frontmatter[currentKey])) {
              frontmatter[currentKey] = [];
            }
            (frontmatter[currentKey] as string[]).push(item);
          }
          continue;
        }

        // Wrapped continuation line of a YAML list item (indented >= 4 spaces under "- ...")
        if (isList && currentKey && Array.isArray(frontmatter[currentKey]) && frontmatter[currentKey].length > 0 && /^\s{3,}/.test(rawLine)) {
          const listArr = frontmatter[currentKey] as string[];
          const lastIdx = listArr.length - 1;
          let cont = trimmed.replace(/^["']|["']$/g, '').replace(/\\$/, '').trim();
          if (cont) {
            listArr[lastIdx] = `${listArr[lastIdx]} ${cont}`.trim();
          }
          continue;
        }

        // Key: value line (must start at column 0 so indented colons inside text don't split)
        const colonIndex = !/^\s/.test(line) ? line.indexOf(':') : -1;
        if (colonIndex !== -1) {
          flushScalar();

          const key = line.slice(0, colonIndex).trim();
          let value = line.slice(colonIndex + 1).trim();

          currentKey = key;

          if (value === '>-' || value === '>' || value === '|' || value === '|-') {
            isMultilineScalar = true;
            multilineQuoteType = null;
            multilineBuffer = [];
            isList = false;
          } else if (value === '' || value === '[]') {
            isList = true;
            isMultilineScalar = false;
            multilineQuoteType = null;
            frontmatter[key] = [];
          } else if (value.startsWith('[') && value.endsWith(']')) {
            isList = false;
            isMultilineScalar = false;
            multilineQuoteType = null;
            const items = value
              .slice(1, -1)
              .split(',')
              .map(s => s.trim().replace(/^["']|["']$/g, ''))
              .filter(Boolean);
            frontmatter[key] = items;
          } else if (value.startsWith('"') && !(value.length > 1 && value.endsWith('"') && !value.endsWith('\\"')) ) {
            // Multi-line double-quoted string wrapped by YAML serializer (e.g., long Decap CMS title)
            isList = false;
            isMultilineScalar = true;
            multilineQuoteType = '"';
            multilineBuffer = [value];
          } else if (value.startsWith("'") && !(value.length > 1 && value.endsWith("'") && !value.endsWith("''"))) {
            // Multi-line single-quoted string wrapped by YAML serializer
            isList = false;
            isMultilineScalar = true;
            multilineQuoteType = "'";
            multilineBuffer = [value];
          } else {
            isList = false;
            isMultilineScalar = false;
            multilineQuoteType = null;
            if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
              value = unescapeYamlDoubleQuoted(value.slice(1, -1));
            } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
              value = value.slice(1, -1).replace(/''/g, "'");
            }
            frontmatter[key] = value;
          }
        }
      }

      flushScalar();
    }
  } catch (err) {
    console.warn('Safe catch: Error parsing markdown frontmatter:', err);
  }

  return { frontmatter, body };
}

/**
 * Formats an ISO or date string into standard human-readable display.
 */
function formatBlogDate(dateStr?: string): string {
  if (!dateStr || typeof dateStr !== 'string') return 'Field Dispatch';
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(d);
    }
  } catch {
    // fallback
  }
  return dateStr;
}

/**
 * Estimates reading time from text content.
 */
function calculateReadingTime(text: string): string {
  if (!text || typeof text !== 'string') return '3 min read';
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}

/**
 * Normalizes text to lowercase alphanumeric without diacritics for flexible matching.
 * Leverages the shared slugify function for uniform Romanian diacritics handling.
 */
export function normalizeKeyword(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return slugify(input);
}

/**
 * Eagerly imports all Markdown files in content/blog via Vite.
 * In a static build, these are bundled at compile time.
 */
const rawMarkdownModules = import.meta.glob('/content/blog/**/*.{md,markdown}', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

let cachedPosts: MarkdownBlogPost[] | null = null;

/**
 * Parses and returns all Markdown blog posts from content/blog/
 * Safely handles any single corrupted markdown file without breaking the list.
 */
export function getMarkdownBlogPosts(): MarkdownBlogPost[] {
  if (cachedPosts) {
    return cachedPosts;
  }

  const posts: MarkdownBlogPost[] = [];

  for (const [filePath, rawContent] of Object.entries(rawMarkdownModules)) {
    try {
      if (!rawContent || typeof rawContent !== 'string') continue;

      // Derive file slug from path (e.g. /content/blog/2026-09-17-welcome-to-transylvania.md -> 2026-09-17-welcome-to-transylvania)
      const filename = filePath.split('/').pop()?.replace(/\.(md|markdown)$/i, '') || 'dispatch';

      const { frontmatter, body } = parseFrontmatterAndBody(rawContent);

      // Ensure canonical ASCII slug even if frontmatter contains custom slug or non-ASCII characters
      const rawSlug = typeof frontmatter.slug === 'string' && frontmatter.slug.trim()
        ? frontmatter.slug.trim()
        : filename;
      const canonicalSlug = slugify(rawSlug);
      const shortSlug = slugify(canonicalSlug.replace(/^\d{4}-\d{2}-\d{2}-/, ''));

      const rawTitle = typeof frontmatter.title === 'string' ? sanitizePostTitle(frontmatter.title) : '';
      const title = rawTitle || shortSlug.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

      const rawDate = typeof frontmatter.date === 'string' ? frontmatter.date.trim() : '';
      const formattedDate = formatBlogDate(rawDate);

      // Safe author name: NEVER an object or empty, default to "The Traveller"
      let authorName = 'The Traveller';
      if (typeof frontmatter.author === 'string' && frontmatter.author.trim()) {
        authorName = frontmatter.author.trim();
      } else if (frontmatter.author && typeof frontmatter.author === 'object') {
        if (typeof frontmatter.author.name === 'string' && frontmatter.author.name.trim()) {
          authorName = frontmatter.author.name.trim();
        }
      }

      // Parse markdown body to HTML
      let contentHtml = '';
      try {
        const renderer = createMarkdownRenderer();
        const parsedHtml = marked.parse(body, { renderer, async: false }) as string;
        // Unwrap <p><figure>...</figure></p> so <figure> is valid HTML5 outside <p>
        contentHtml = parsedHtml.replace(/<p>\s*(<figure[\s\S]*?<\/figure>)\s*<\/p>/g, '$1');
      } catch (e) {
        console.warn(`Safe catch: marked parsing error in ${filePath}:`, e);
        contentHtml = `<p>${escapeHtml(body)}</p>`;
      }

      // Resolve featured image from frontmatter ("image" matches Decap CMS config, with fallback to first body image)
      const rawHeroImage =
        (typeof frontmatter.image === 'string' && frontmatter.image.trim()) ||
        (typeof frontmatter.heroImage === 'string' && frontmatter.heroImage.trim()) ||
        (typeof frontmatter.featuredImage === 'string' && frontmatter.featuredImage.trim()) ||
        '';
      const normalizedFrontmatterHero = normalizeMediaPath(rawHeroImage);
      const fallbackBodyImg = !normalizedFrontmatterHero ? extractFirstImageFromRenderedHtml(contentHtml) : { src: '' };
      const heroImage = normalizedFrontmatterHero || fallbackBodyImg.src;

      let excerpt = '';
      if (typeof frontmatter.description === 'string' && frontmatter.description.trim()) {
        excerpt = frontmatter.description.trim();
      } else if (typeof frontmatter.excerpt === 'string' && frontmatter.excerpt.trim()) {
        excerpt = frontmatter.excerpt.trim();
      } else {
        const plainText = body
          .replace(/!\[.*?\]\(.*?\)/g, '')
          .replace(/\[(.*?)\]\(.*?\)/g, '$1')
          .replace(/[#*`_\[\]]/g, '')
          .trim();
        excerpt = plainText.slice(0, 160) + (plainText.length > 160 ? '...' : '');
      }

      // Parse tags safely into string[] (also split space/hashtag-separated single tag lines from CMS)
      let tags: string[] = [];
      if (Array.isArray(frontmatter.tags)) {
        tags = frontmatter.tags
          .filter((t: any): t is string => typeof t === 'string' && Boolean(t.trim()))
          .flatMap((t: string) => t.split(/[\s,#]+/))
          .map((t: string) => normalizeKeyword(t))
          .filter(Boolean);
      } else if (typeof frontmatter.tags === 'string' && frontmatter.tags.trim()) {
        tags = frontmatter.tags
          .split(/[\s,#]+/)
          .map((t: string) => normalizeKeyword(t.trim()))
          .filter(Boolean);
      }
      if (tags.length === 0) {
        tags = ['field-notes', 'transylvania'];
      }
      tags = Array.from(new Set(tags));

      const categoryName = typeof frontmatter.category === 'string' && frontmatter.category.trim()
        ? frontmatter.category.trim()
        : 'Field Journal';

      // Hero credit ONLY when explicitly provided in frontmatter (image_credit / photoCredit),
      // or from the fallback body image if no featured image was set. Never default to authorName.
      const explicitHeroCredit =
        (typeof frontmatter.image_credit === 'string' && frontmatter.image_credit.trim()) ||
        (typeof frontmatter.photoCredit === 'string' && frontmatter.photoCredit.trim()) ||
        '';
      const heroImageCredit = explicitHeroCredit || (!normalizedFrontmatterHero ? fallbackBodyImg.credit : undefined);

      const readTime = calculateReadingTime(body);

      posts.push({
        id: `git-${canonicalSlug}`,
        slug: canonicalSlug,
        shortSlug,
        title,
        excerpt,
        contentMarkdown: body,
        contentHtml,
        date: rawDate || new Date().toISOString(),
        formattedDate,
        link: `/blog/${canonicalSlug}`,
        heroImage,
        heroImageAlt: title,
        heroImageCredit,
        authorName,
        categoryName,
        tags,
        readTime,
        source: 'markdown'
      });
    } catch (postErr) {
      console.error(`Safe catch: Error parsing markdown post file at ${filePath}:`, postErr);
      // Skip this broken file to keep the application running
    }
  }

  // Sort posts in descending order by date (newest first)
  posts.sort((a, b) => {
    const timeA = new Date(a.date).getTime() || 0;
    const timeB = new Date(b.date).getTime() || 0;
    return timeB - timeA;
  });

  cachedPosts = posts;
  return posts;
}

/**
 * Finds a Markdown blog post by full slug, short slug, or sanitized title.
 * Safe against missing/unmatched slugs, diacritics, percent-encoding, and unicode normalization differences.
 */
export function getMarkdownPostBySlug(slug: string): MarkdownBlogPost | undefined {
  if (!slug) return undefined;
  try {
    const posts = getMarkdownBlogPosts();
    const normalized = slugify(slug);
    return posts.find(p => 
      slugify(p.slug) === normalized || 
      slugify(p.shortSlug) === normalized ||
      slugify(p.title) === normalized
    );
  } catch (err) {
    console.error('Safe catch: getMarkdownPostBySlug failed:', err);
    return undefined;
  }
}

/**
 * ISSUE 3 HELPER:
 * Filters and ranks blog posts by matching tags, destination location slugs, or keywords.
 * 
 * Examples:
 * - Matching Praid: matches posts tagged 'praid', 'salina-praid', 'salt-mine', 'harghita'
 * - Matching Târgu Mureș: matches posts for Târgu Mureș or its regional hubs (Praid, Sovata)
 * - Matching Turda: matches posts for 'turda', 'salina-turda', 'salt-mines'
 * 
 * Returns matching blog posts ordered by relevance score, then by newest date.
 */
export function getBlogPostsForDestination(
  destinationOrSlug: DestinationRef | string,
  limit: number = 6
): MarkdownBlogPost[] {
  try {
    const allPosts = getMarkdownBlogPosts();
    if (!allPosts || allPosts.length === 0) return [];

    let targetSlug = '';
    let targetKeywords: string[] = [];

    if (typeof destinationOrSlug === 'string') {
      targetSlug = normalizeKeyword(destinationOrSlug);
      // Generate keywords from slug pieces (e.g. 'praid-salt-mine' -> ['praid-salt-mine', 'praid', 'salt', 'mine'])
      targetKeywords = [
        targetSlug,
        ...targetSlug.split('-').filter(w => w.length > 2)
      ];
    } else if (destinationOrSlug && typeof destinationOrSlug === 'object') {
      targetSlug = normalizeKeyword(destinationOrSlug.slug || '');
      const slugWords = targetSlug.split('-').filter(w => w.length > 2);
      
      const nameKeywords = [
        destinationOrSlug.name,
        destinationOrSlug.romanianName,
        destinationOrSlug.hungarianName
      ]
        .filter(Boolean)
        .map(n => normalizeKeyword(n as string));

      const nearbyKeywords = (destinationOrSlug.nearbyDestinationIds || []).map(normalizeKeyword);
      const gatewayKeywords = destinationOrSlug.gatewayCityId ? [normalizeKeyword(destinationOrSlug.gatewayCityId)] : [];

      targetKeywords = Array.from(new Set([
        targetSlug,
        ...slugWords,
        ...nameKeywords,
        ...nearbyKeywords,
        ...gatewayKeywords
      ]));
    }

    if (targetKeywords.length === 0) return [];

    // Score posts based on match strength
    const scoredPosts: { post: MarkdownBlogPost; score: number }[] = [];

    for (const post of allPosts) {
      let score = 0;
      const postTagsNormalized = post.tags.map(normalizeKeyword);
      const postTitleNormalized = normalizeKeyword(post.title);
      const postSlugNormalized = normalizeKeyword(post.slug);
      const postExcerptNormalized = normalizeKeyword(post.excerpt);

      for (const kw of targetKeywords) {
        if (!kw || kw.length < 3) continue;

        // 1. Direct tag match (highest weight)
        if (postTagsNormalized.includes(kw)) {
          score += 10;
        } else if (postTagsNormalized.some(t => t.includes(kw) || kw.includes(t))) {
          score += 5;
        }

        // 2. Slug or shortSlug match
        if (postSlugNormalized.includes(kw)) {
          score += 8;
        }

        // 3. Title match
        if (postTitleNormalized.includes(kw)) {
          score += 6;
        }

        // 4. Excerpt match
        if (postExcerptNormalized.includes(kw)) {
          score += 2;
        }
      }

      if (score > 0) {
        scoredPosts.push({ post, score });
      }
    }

    // Sort by highest score first, then newest date
    scoredPosts.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return new Date(b.post.date).getTime() - new Date(a.post.date).getTime();
    });

    return scoredPosts.slice(0, limit).map(item => item.post);
  } catch (err) {
    console.error('Safe catch: getBlogPostsForDestination failed:', err);
    return [];
  }
}

/**
 * Filter blog posts by freeform keywords or tag arrays
 */
export function filterBlogPostsByKeywords(
  keywords: string[] | string,
  limit: number = 6
): MarkdownBlogPost[] {
  const kwList = Array.isArray(keywords)
    ? keywords.map(normalizeKeyword)
    : [normalizeKeyword(keywords)];

  const allPosts = getMarkdownBlogPosts();
  return allPosts
    .filter(post => {
      const postTags = post.tags.map(normalizeKeyword);
      const postText = normalizeKeyword(`${post.title} ${post.excerpt}`);
      return kwList.some(kw => postTags.includes(kw) || postText.includes(kw));
    })
    .slice(0, limit);
}
