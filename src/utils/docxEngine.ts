import JSZip from 'jszip';
import katex from 'katex';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { convertMetafileToDataUrl } from 'emf-converter';
import { ommlElementToLatex } from './ommlToLatex';

interface MathToken {
  token: string;
  latex: string;
  displayMode: boolean;
}

interface ImageToken {
  token: string;
  dataUrl: string;
  widthCss?: string;
  heightCss?: string;
  verticalAlignPt?: number;
  isMathType: boolean;
}

export interface DocxRenderStats {
  pageCount: number;
  ommlCount: number;
  metafileConvertedCount: number;
  vmlRescuedCount: number;
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const METAFILE_EXTS = new Set(['wmf', 'emf', 'wmz', 'emz']);

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

function getExt(path: string): string {
  const m = path.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function localName(el: Element): string {
  return el.localName || el.nodeName.split(':').pop() || '';
}

function parseStyleDim(style: string | null, prop: 'width' | 'height'): string | undefined {
  if (!style) return undefined;
  const m = style.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i'));
  return m ? m[1].trim() : undefined;
}

function getRelIdFromImageData(el: Element): string | null {
  return (
    el.getAttribute('r:id') ??
    el.getAttribute('r:embed') ??
    el.getAttribute('o:relid') ??
    el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ??
    el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ??
    el.getAttribute('id')
  );
}

function normalizeZipTarget(baseFolder: string, target: string): string {
  const clean = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.startsWith('word/')) return clean;
  const parts = (baseFolder + clean).split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

/**
 * High-fidelity offline DOCX renderer built specifically for Vietnamese Math & STEM documents:
 * 1. Converts all embedded .wmf / .emf / .wmz / .emz (including MathType formulas & legacy vector graphics)
 *    to crisp 2x PNG data URLs with Vietnamese ANSI 1258 codepage support.
 * 2. Converts all Word native OMML equations (<m:oMath>, <m:oMathPara>) into LaTeX -> KaTeX HTML.
 * 3. Rescues VML objects (<w:object>, <w:pict>, <v:imagedata>) and preserves MathType vertical baseline shifts.
 * 4. Renders complete Word document layout (pages, tables, styles) via docx-preview, then hydrates tokens.
 */
export async function renderEnhancedDocx(
  buffer: ArrayBuffer,
  host: HTMLElement
): Promise<DocxRenderStats> {
  const zip = await JSZip.loadAsync(buffer.slice(0));

  const mediaDataUrlMap = new Map<string, string>(); // normalized zip path -> data:image/...
  const renamedMediaMap = new Map<string, string>(); // old path (.wmf/.emf) -> new path (.png)
  let metafileConvertedCount = 0;

  // Step 1: Process all media files in word/media/*
  const mediaEntries = Object.keys(zip.files).filter(
    (name) => !zip.files[name].dir && name.toLowerCase().startsWith('word/media/')
  );

  for (const path of mediaEntries) {
    const ext = getExt(path);
    const bytes = await zip.files[path].async('uint8array');

    if (METAFILE_EXTS.has(ext)) {
      try {
        const pngDataUrl = await convertMetafileToDataUrl(bytes, {
          dpiScale: 2,
          viewport: 'frame',
          ansiCodePage: 1258,
          wmfAnsiCodePage: 1258,
          maxWidth: 1800,
          maxHeight: 1800,
        });
        if (pngDataUrl) {
          const newPath = path.replace(/\.[^.]+$/, '.png');
          const pngBytes = dataUrlToUint8Array(pngDataUrl);
          zip.file(newPath, pngBytes);
          mediaDataUrlMap.set(path.toLowerCase(), pngDataUrl);
          mediaDataUrlMap.set(newPath.toLowerCase(), pngDataUrl);
          renamedMediaMap.set(path.toLowerCase(), newPath);
          metafileConvertedCount++;
        }
      } catch (err) {
        console.warn('[PiNote DOCX] Failed to convert metafile:', path, err);
      }
    } else if (MIME_BY_EXT[ext]) {
      const dataUrl = `data:${MIME_BY_EXT[ext]};base64,${uint8ArrayToBase64(bytes)}`;
      mediaDataUrlMap.set(path.toLowerCase(), dataUrl);
    }
  }

  // Step 2: Update Content_Types.xml so PNG is always declared
  const contentTypesFile = zip.file('[Content_Types].xml');
  if (contentTypesFile && metafileConvertedCount > 0) {
    let ctXml = await contentTypesFile.async('string');
    if (!/Extension="png"/i.test(ctXml)) {
      ctXml = ctXml.replace(
        '</Types>',
        '<Default Extension="png" ContentType="image/png"/></Types>'
      );
      zip.file('[Content_Types].xml', ctXml);
    }
  }

  // Step 3: Parse & update relationships (*.rels) so .wmf/.emf targets point to converted .png
  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const docRelsByXml = new Map<string, Map<string, string>>(); // xmlPath -> (rId -> normalized zip target)

  const relsPaths = Object.keys(zip.files).filter(
    (name) => !zip.files[name].dir && name.toLowerCase().startsWith('word/_rels/') && name.endsWith('.rels')
  );

  for (const relsPath of relsPaths) {
    const relsXmlText = await zip.files[relsPath].async('string');
    const relsDoc = parser.parseFromString(relsXmlText, 'application/xml');
    const relMap = new Map<string, string>();
    const relNodes = Array.from(relsDoc.getElementsByTagName('*')).filter(
      (el) => localName(el) === 'Relationship'
    );

    let modified = false;
    for (const rel of relNodes) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (!id || !target) continue;
      if (rel.getAttribute('TargetMode') === 'External') continue;

      const norm = normalizeZipTarget('word/', target);
      const renamed = renamedMediaMap.get(norm.toLowerCase());
      if (renamed) {
        const relTarget = renamed.startsWith('word/') ? renamed.slice(5) : renamed;
        rel.setAttribute('Target', relTarget);
        relMap.set(id, renamed.toLowerCase());
        modified = true;
      } else {
        relMap.set(id, norm.toLowerCase());
      }
    }

    if (modified) {
      zip.file(relsPath, serializer.serializeToString(relsDoc));
    }

    // Map "word/_rels/document.xml.rels" -> "word/document.xml"
    const ownerXml = 'word/' + relsPath.slice('word/_rels/'.length, -'.rels'.length);
    docRelsByXml.set(ownerXml.toLowerCase(), relMap);
  }

  // Step 4: Patch word/document.xml (plus headers/footers/footnotes) for OMML & VML/MathType
  const mathTokens: MathToken[] = [];
  const imageTokens: ImageToken[] = [];

  const xmlTargets = Object.keys(zip.files).filter((name) => {
    if (zip.files[name].dir) return false;
    const lower = name.toLowerCase();
    return (
      lower === 'word/document.xml' ||
      /^word\/(header|footer)\d*\.xml$/.test(lower) ||
      lower === 'word/footnotes.xml' ||
      lower === 'word/endnotes.xml'
    );
  });

  for (const xmlPath of xmlTargets) {
    const xmlStr = await zip.files[xmlPath].async('string');
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
    if (xmlDoc.getElementsByTagName('parsererror').length > 0) continue;

    const relMap = docRelsByXml.get(xmlPath.toLowerCase()) ?? docRelsByXml.get('word/document.xml') ?? new Map();
    let xmlChanged = false;

    // 4A. Unwrap <mc:AlternateContent> carefully so Choice/Fallback math & VML aren't lost
    const altNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter(
      (el) => localName(el) === 'AlternateContent'
    );
    for (const alt of altNodes) {
      if (!alt.parentNode) continue;
      const choice = Array.from(alt.children).find((c) => localName(c) === 'Choice');
      const fallback = Array.from(alt.children).find((c) => localName(c) === 'Fallback');
      const choiceHasBlip = Boolean(
        choice && Array.from(choice.getElementsByTagName('*')).some((el) => localName(el) === 'blip')
      );
      const choiceHasMath = Boolean(
        choice && Array.from(choice.getElementsByTagName('*')).some((el) => localName(el) === 'oMath')
      );
      const fallbackHasImg = Boolean(
        fallback && Array.from(fallback.getElementsByTagName('*')).some((el) => localName(el) === 'imagedata')
      );

      // Prefer fallback image when Choice is a DrawingML shape without an embedded image/math
      if (!choiceHasBlip && !choiceHasMath && fallback && fallbackHasImg) {
        while (fallback.firstChild) {
          alt.parentNode.insertBefore(fallback.firstChild, alt);
        }
        alt.parentNode.removeChild(alt);
        xmlChanged = true;
      }
    }

    // 4B. Convert Word native <m:oMathPara> (display equations) -> KaTeX tokens
    const mathParas = Array.from(xmlDoc.getElementsByTagName('*')).filter(
      (el) => localName(el) === 'oMathPara'
    );
    for (const mp of mathParas) {
      if (!mp.parentNode) continue;
      const latex = ommlElementToLatex(mp);
      if (!latex) continue;
      const token = `⟦PMATH_${mathTokens.length}⟧`;
      mathTokens.push({ token, latex, displayMode: true });

      const run = xmlDoc.createElementNS(W_NS, 'w:r');
      const t = xmlDoc.createElementNS(W_NS, 'w:t');
      t.textContent = token;
      run.appendChild(t);
      mp.parentNode.replaceChild(run, mp);
      xmlChanged = true;
    }

    // 4C. Convert remaining inline <m:oMath> -> KaTeX tokens
    const inlineMaths = Array.from(xmlDoc.getElementsByTagName('*')).filter(
      (el) => localName(el) === 'oMath'
    );
    for (const om of inlineMaths) {
      if (!om.parentNode) continue;
      const latex = ommlElementToLatex(om);
      if (!latex) continue;
      const token = `⟦PMATH_${mathTokens.length}⟧`;
      mathTokens.push({ token, latex, displayMode: false });

      const t = xmlDoc.createElementNS(W_NS, 'w:t');
      t.textContent = token;
      if (om.parentElement && localName(om.parentElement) === 'r') {
        om.parentNode.replaceChild(t, om);
      } else {
        const run = xmlDoc.createElementNS(W_NS, 'w:r');
        run.appendChild(t);
        om.parentNode.replaceChild(run, om);
      }
      xmlChanged = true;
    }

    // 4D. Rescue <w:object> (MathType equations!) and <w:pict> (VML images!)
    const legacyNodes = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => {
      const n = localName(el);
      return n === 'object' || n === 'pict';
    });

    for (const node of legacyNodes) {
      if (!node.parentNode) continue;
      const imgDataEl = Array.from(node.getElementsByTagName('*')).find(
        (el) => localName(el) === 'imagedata'
      );
      if (!imgDataEl) continue;

      const rId = getRelIdFromImageData(imgDataEl);
      if (!rId) continue;
      const mediaPath = relMap.get(rId);
      if (!mediaPath) continue;
      const dataUrl = mediaDataUrlMap.get(mediaPath);
      if (!dataUrl) continue;

      const shapeEl = Array.from(node.getElementsByTagName('*')).find(
        (el) => localName(el) === 'shape' || localName(el) === 'rect'
      );
      const styleStr = shapeEl?.getAttribute('style') ?? null;
      const widthCss = parseStyleDim(styleStr, 'width');
      const heightCss = parseStyleDim(styleStr, 'height');

      // Check MathType vertical baseline shift from parent <w:r><w:rPr><w:position w:val="..."/>
      let verticalAlignPt: number | undefined;
      const parentRun = node.parentElement && localName(node.parentElement) === 'r' ? node.parentElement : null;
      if (parentRun) {
        const posEl = Array.from(parentRun.getElementsByTagName('*')).find(
          (el) => localName(el) === 'position'
        );
        const val = posEl?.getAttribute('w:val') ?? posEl?.getAttribute('val');
        if (val && !Number.isNaN(Number(val))) {
          verticalAlignPt = Number(val) / 2; // OOXML w:position is in half-points
          posEl?.parentNode?.removeChild(posEl); // Prevent double baseline shift by docx-preview
        }
      }

      const isMathType = localName(node) === 'object';
      const token = `⟦PIMG_${imageTokens.length}⟧`;
      imageTokens.push({
        token,
        dataUrl,
        widthCss,
        heightCss,
        verticalAlignPt,
        isMathType,
      });

      const t = xmlDoc.createElementNS(W_NS, 'w:t');
      t.textContent = token;
      if (parentRun) {
        node.parentNode.replaceChild(t, node);
      } else {
        const run = xmlDoc.createElementNS(W_NS, 'w:r');
        run.appendChild(t);
        node.parentNode.replaceChild(run, node);
      }
      xmlChanged = true;
    }

    if (xmlChanged) {
      zip.file(xmlPath, serializer.serializeToString(xmlDoc));
    }
  }

  // Step 5: Repack patched DOCX & render with docx-preview
  const patchedBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  host.innerHTML = '';

  await renderDocxAsync(patchedBuffer, host, undefined, {
    className: 'pinote-docx',
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    breakPages: true,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    experimental: true,
  });

  // Step 6: Hydrate all ⟦PMATH_k⟧ and ⟦PIMG_k⟧ tokens in the rendered DOM
  const mathMap = new Map(mathTokens.map((m) => [m.token, m]));
  const imgMap = new Map(imageTokens.map((im) => [im.token, im]));

  if (mathTokens.length > 0 || imageTokens.length > 0) {
    const tokenRegex = /(⟦P(?:MATH|IMG)_\d+⟧)/g;
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if (current.nodeValue && current.nodeValue.includes('⟦P')) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    for (const tn of textNodes) {
      const val = tn.nodeValue ?? '';
      const parts = val.split(tokenRegex);
      if (parts.length <= 1) continue;

      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        const mathItem = mathMap.get(part);
        if (mathItem) {
          const holder = document.createElement(mathItem.displayMode ? 'div' : 'span');
          holder.className = mathItem.displayMode ? 'pinote-docx-math-block' : 'pinote-docx-math-inline';
          try {
            holder.innerHTML = katex.renderToString(mathItem.latex, {
              displayMode: mathItem.displayMode,
              throwOnError: false,
              strict: false,
            });
          } catch {
            holder.textContent = mathItem.latex;
          }
          frag.appendChild(holder);
          continue;
        }

        const imgItem = imgMap.get(part);
        if (imgItem) {
          const img = document.createElement('img');
          img.src = imgItem.dataUrl;
          img.className = imgItem.isMathType ? 'pinote-docx-mathtype-img' : 'pinote-docx-vml-img';
          if (imgItem.widthCss) img.style.width = imgItem.widthCss;
          if (imgItem.heightCss) img.style.height = imgItem.heightCss;
          if (imgItem.verticalAlignPt !== undefined) {
            img.style.verticalAlign = `${imgItem.verticalAlignPt}pt`;
          } else if (imgItem.isMathType) {
            img.style.verticalAlign = 'middle';
          }
          frag.appendChild(img);
          continue;
        }

        frag.appendChild(document.createTextNode(part));
      }
      tn.parentNode?.replaceChild(frag, tn);
    }
  }

  // Wait for all images in host to finish decoding so layout & cropping are 100% ready
  const allImgs = Array.from(host.querySelectorAll('img'));
  await Promise.all(
    allImgs.map(
      (img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            })
    )
  );

  const sections = host.querySelectorAll('section.pinote-docx');
  return {
    pageCount: Math.max(1, sections.length),
    ommlCount: mathTokens.length,
    metafileConvertedCount,
    vmlRescuedCount: imageTokens.length,
  };
}
