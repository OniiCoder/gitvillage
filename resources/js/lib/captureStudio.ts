import type { GitHubHeatmapData, GitHubWrappedData, RepoVillageGraph } from '@/types/village';

function resolvePublicHost(): string {
  return typeof window !== 'undefined' &&
    window.location.hostname &&
    !window.location.hostname.endsWith('.test') &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
    ? window.location.hostname
    : 'gitvillage.on-forge.com';
}

function drawWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  graph: RepoVillageGraph,
  heatmap?: GitHubHeatmapData | null,
  wrapped?: GitHubWrappedData | null,
): void {
  const scale = Math.max(0.7, Math.min(1.35, width / 1440));
  const pad = Math.round(24 * scale);
  const pillH = Math.round(44 * scale);
  const host = resolvePublicHost();

  let leftText: string;
  let rightText: string;
  if (wrapped) {
    leftText = `🎁 @${wrapped.username} · ${wrapped.year} Git Wrapped`;
    rightText = `${wrapped.persona.title} · ${wrapped.heatmap.totalContributions.toLocaleString()} contribs · ${host}/wrapped`;
  } else if (heatmap) {
    leftText = `GitVillage · @${heatmap.username}`;
    rightText = `${heatmap.totalContributions.toLocaleString()} contribs · ${heatmap.longestStreak}d streak · ${host}/u/${heatmap.username}`;
  } else {
    const repoTitle = graph.isDemo
      ? 'gitvillage/sky-village'
      : graph.isLocal
        ? `${graph.repo} (local)`
        : `${graph.owner}/${graph.repo}`;

    const commitTotal = [...graph.commitsBySha.values()].length;
    const islandTotal = graph.branches.length;
    leftText = `GitVillage · ${repoTitle}`;
    rightText = `${commitTotal} commits · ${islandTotal} island${islandTotal === 1 ? '' : 's'} · ${host}`;
  }

  ctx.save();
  ctx.font = `600 ${Math.round(14 * scale)}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`;
  const leftW = ctx.measureText(leftText).width;
  ctx.font = `500 ${Math.round(12.5 * scale)}px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
  const rightW = ctx.measureText(rightText).width;

  const dotR = Math.round(5 * scale);
  const innerGap = Math.round(14 * scale);
  const pillW = Math.min(
    width - pad * 2,
    Math.round(leftW + rightW + innerGap * 3 + dotR * 2 + 26 * scale),
  );
  const x = width - pad - pillW;
  const y = height - pad - pillH;

  // Frosted dark graphite capsule
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.lineWidth = Math.max(1, scale);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();

  // Luminous emerald status dot
  const dotX = x + Math.round(18 * scale);
  const centerY = y + pillH / 2;
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(dotX, centerY, dotR, 0, Math.PI * 2);
  ctx.fill();

  // Repo title
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(14 * scale)}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`;
  const textX = dotX + dotR + Math.round(9 * scale);
  ctx.fillText(leftText, textX, centerY + 0.5);

  // Subtle divider + URL metadata if width permits
  if (textX + leftW + innerGap + rightW < x + pillW - 10) {
    const sepX = textX + leftW + Math.round(innerGap * 0.55);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(sepX, y + pillH * 0.28);
    ctx.lineTo(sepX, y + pillH * 0.72);
    ctx.stroke();

    ctx.fillStyle = '#93c5fd';
    ctx.font = `500 ${Math.round(12.5 * scale)}px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(rightText, sepX + Math.round(innerGap * 0.55), centerY + 0.5);
  }

  ctx.restore();
}

function sanitizeFileSlug(
  graph: RepoVillageGraph,
  heatmap?: GitHubHeatmapData | null,
  wrapped?: GitHubWrappedData | null,
): string {
  const raw = wrapped
    ? `${wrapped.username}-${wrapped.year}-wrapped`
    : heatmap
      ? `heatmap-${heatmap.username}`
      : graph.isDemo
        ? 'sky-village'
        : `${graph.owner}-${graph.repo}`;
  return raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'gitvillage';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function loadCorsImage(url: string, timeoutMs = 1800): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      resolve(null);
    }, timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

const SF_DISPLAY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Helvetica Neue", system-ui, sans-serif';
const SF_TEXT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Helvetica Neue", system-ui, sans-serif';
const SF_MONO = '"SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const candidate = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines - 1) {
          const rest = words.slice(i).join(' ');
          lines.push(truncateTextToWidth(ctx, rest, maxWidth));
          return lines;
        }
        current = words[i];
      } else {
        lines.push(truncateTextToWidth(ctx, words[i], maxWidth));
        if (lines.length === maxLines) return lines;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function formatPrettyMonthDay(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${months[idx]} ${Number(m[3])}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawAppleBentoTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  glowHex?: string,
): void {
  ctx.save();
  const fillGrad = ctx.createLinearGradient(x, y, x, y + h);
  fillGrad.addColorStop(0, 'rgba(255, 255, 255, 0.068)');
  fillGrad.addColorStop(1, 'rgba(255, 255, 255, 0.024)');
  ctx.fillStyle = fillGrad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();

  if (glowHex) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    const cornerGlow = ctx.createRadialGradient(x + w * 0.88, y + h * 0.14, 8, x + w * 0.88, y + h * 0.14, w * 0.72);
    cornerGlow.addColorStop(0, hexToRgba(glowHex, 0.13));
    cornerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cornerGlow;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  // Top-lit Apple specular hairline
  const rimGrad = ctx.createLinearGradient(x, y, x, y + h);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.17)');
  rimGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.055)');
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = rimGrad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.stroke();
  ctx.restore();
}

function drawGitVillageMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#3b82f6');
  grad.addColorStop(1, '#4f46e5');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.28);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Crisp vector mountain/island spire + floating wave
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.8, size * 0.075);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = x + size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, y + size * 0.23);
  ctx.lineTo(x + size * 0.68, y + size * 0.54);
  ctx.lineTo(x + size * 0.32, y + size * 0.54);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + size * 0.22, y + size * 0.69);
  ctx.quadraticCurveTo(x + size * 0.36, y + size * 0.76, cx, y + size * 0.69);
  ctx.quadraticCurveTo(x + size * 0.64, y + size * 0.62, x + size * 0.78, y + size * 0.69);
  ctx.stroke();
  ctx.restore();
}

function drawStarGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawNorthEastArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + size);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x + size * 0.28, y);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size, y + size * 0.72);
  ctx.stroke();
  ctx.restore();
}

/**
 * Composites an Apple Replay × Apple Keynote Bento 1600x2000 (2x Retina 4:5 portrait)
 * 2026 Git Wrapped Collector Card PNG with studio-framed 3D Skyline, specular glass tiles,
 * tight SF Pro Display typography, quarterly cadence bars, and segmented Tech DNA spectrum.
 */
export async function captureWrappedCardPng(
  sourceCanvas: HTMLCanvasElement,
  wrapped: GitHubWrappedData,
): Promise<string> {
  const w = 1600;
  const h = 2000;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const host = resolvePublicHost();
  const accent = wrapped.persona.accentHex || '#fbbf24';
  const secondaryTone = wrapped.topLanguages[0]?.color || '#38bdf8';
  const avatarImg = await loadCorsImage(wrapped.avatarUrl);

  // 1. Apple Pro Space Black Canvas + Diffused Mesh Aura
  const bgBase = ctx.createLinearGradient(0, 0, 0, h);
  bgBase.addColorStop(0, '#050609');
  bgBase.addColorStop(0.5, '#090b11');
  bgBase.addColorStop(1, '#040507');
  ctx.fillStyle = bgBase;
  ctx.fillRect(0, 0, w, h);

  const auraTopRight = ctx.createRadialGradient(w * 0.84, 210, 40, w * 0.84, 210, 920);
  auraTopRight.addColorStop(0, hexToRgba(accent, 0.19));
  auraTopRight.addColorStop(0.55, hexToRgba(accent, 0.05));
  auraTopRight.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraTopRight;
  ctx.fillRect(0, 0, w, h);

  const auraMidLeft = ctx.createRadialGradient(180, 1080, 40, 180, 1080, 960);
  auraMidLeft.addColorStop(0, hexToRgba(secondaryTone, 0.16));
  auraMidLeft.addColorStop(0.6, 'rgba(56, 189, 248, 0.04)');
  auraMidLeft.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraMidLeft;
  ctx.fillRect(0, 0, w, h);

  // 2. Main Frosted Titanium Bento Sheet (x = 48..1552, y = 48..1952)
  const sheetX = 48;
  const sheetY = 48;
  const sheetW = w - 96; // 1504
  const sheetH = h - 96; // 1904
  const sheetGrad = ctx.createLinearGradient(0, sheetY, 0, sheetY + sheetH);
  sheetGrad.addColorStop(0, 'rgba(22, 24, 33, 0.84)');
  sheetGrad.addColorStop(1, 'rgba(11, 13, 19, 0.94)');
  ctx.fillStyle = sheetGrad;
  ctx.beginPath();
  ctx.roundRect(sheetX, sheetY, sheetW, sheetH, 56);
  ctx.fill();

  const sheetRim = ctx.createLinearGradient(0, sheetY, 0, sheetY + sheetH);
  sheetRim.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
  sheetRim.addColorStop(0.35, 'rgba(255, 255, 255, 0.07)');
  sheetRim.addColorStop(1, 'rgba(255, 255, 255, 0.11)');
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = sheetRim;
  ctx.beginPath();
  ctx.roundRect(sheetX, sheetY, sheetW, sheetH, 56);
  ctx.stroke();

  const padX = 100;
  const innerW = w - padX * 2; // 1400

  // 3. Editorial Apple Header & Brand Lockup (y = 102..142)
  drawGitVillageMark(ctx, padX, 102, 36);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5f5f7';
  ctx.font = `600 24px ${SF_DISPLAY}`;
  ctx.fillText('GitVillage', padX + 48, 121);
  const gvW = ctx.measureText('GitVillage').width;

  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `400 24px ${SF_DISPLAY}`;
  ctx.fillText(`  ·  Replay ’${String(wrapped.year).slice(-2)}`, padX + 48 + gvW, 121);

  // Subtle top-right edition capsule
  const editionText = `${wrapped.year} YEAR IN CODE`;
  ctx.font = `600 14px ${SF_TEXT}`;
  const edW = Math.round(ctx.measureText(editionText).width + 38);
  const edX = padX + innerW - edW;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.beginPath();
  ctx.roundRect(edX, 101, edW, 38, 19);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.stroke();
  ctx.fillStyle = 'rgba(235, 235, 245, 0.72)';
  ctx.fillText(editionText, edX + 19, 121);

  // 4. Developer Hero Lockup + Right Archetype Crest (y = 172..288)
  const personaDisplay = wrapped.persona.title;
  ctx.font = `600 22px ${SF_DISPLAY}`;
  const pTitleW = ctx.measureText(personaDisplay).width;
  const crestW = Math.min(480, Math.max(290, Math.round(pTitleW + 82)));
  const crestX = padX + innerW - crestW;
  const crestY = 192;
  const crestH = 76;

  drawAppleBentoTile(ctx, crestX, crestY, crestW, crestH, 38, accent);

  // Luminous accent orb inside crest
  const orbX = crestX + 34;
  const orbY = crestY + crestH / 2;
  const orbHalo = ctx.createRadialGradient(orbX, orbY, 2, orbX, orbY, 16);
  orbHalo.addColorStop(0, accent);
  orbHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orbHalo;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(235, 235, 245, 0.5)';
  ctx.font = `600 12px ${SF_TEXT}`;
  ctx.fillText('ARCHETYPE', crestX + 56, crestY + 25);

  ctx.fillStyle = '#f5f5f7';
  ctx.font = `600 22px ${SF_DISPLAY}`;
  ctx.fillText(truncateTextToWidth(ctx, personaDisplay, crestW - 76), crestX + 56, crestY + 51);

  // Circular Avatar with soft elevation & pearl rim
  const avCx = padX + 52;
  const avCy = 230;
  const avR = 52;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
  ctx.fillStyle = '#141722';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
  } else {
    const monGrad = ctx.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
    monGrad.addColorStop(0, accent);
    monGrad.addColorStop(1, '#3b82f6');
    ctx.fillStyle = monGrad;
    ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
    ctx.fillStyle = '#090b10';
    ctx.font = `700 44px ${SF_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText((wrapped.username[0] || 'G').toUpperCase(), avCx, avCy + 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avCx, avCy, avR + 1, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.stroke();

  const textLeft = padX + 128;
  const maxIdentityW = crestX - textLeft - 28;

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 56px ${SF_DISPLAY}`;
  ctx.fillText(truncateTextToWidth(ctx, `@${wrapped.username}`, maxIdentityW), textLeft, 212);

  const metaBits: string[] = [];
  if (wrapped.displayName && wrapped.displayName.toLowerCase() !== wrapped.username.toLowerCase()) {
    metaBits.push(wrapped.displayName);
  }
  if (wrapped.yearsOnGitHub) {
    metaBits.push(`${wrapped.yearsOnGitHub} ${wrapped.yearsOnGitHub === 1 ? 'Year' : 'Years'} on GitHub`);
  }
  metaBits.push(wrapped.chronotype.label);

  ctx.fillStyle = 'rgba(235, 235, 245, 0.56)';
  ctx.font = `400 22px ${SF_TEXT}`;
  ctx.fillText(truncateTextToWidth(ctx, metaBits.join('  ·  '), maxIdentityW), textLeft, 260);

  // 5. Spatial 3D Skyline Hero Stage (x = 100, y = 316, w = 1400, h = 616, r = 40)
  const stageY = 316;
  const stageH = 616;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, stageY, innerW, stageH, 40);
  ctx.clip();

  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);
  const coverScale = Math.max(innerW / srcW, stageH / srcH);
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;
  const drawX = padX + (innerW - drawW) * 0.5;
  const drawY = stageY + (stageH - drawH) * 0.52;
  ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);

  // Subtle ambient backlight bloom over the 3D stage
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const stageBloom = ctx.createRadialGradient(
    padX + innerW * 0.5,
    stageY + stageH * 0.42,
    30,
    padX + innerW * 0.5,
    stageY + stageH * 0.42,
    innerW * 0.52,
  );
  stageBloom.addColorStop(0, hexToRgba(accent, 0.14));
  stageBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = stageBloom;
  ctx.fillRect(padX, stageY, innerW, stageH);
  ctx.restore();

  // Top & bottom subtle vignettes for optical depth
  const topVig = ctx.createLinearGradient(0, stageY, 0, stageY + 110);
  topVig.addColorStop(0, 'rgba(6, 9, 18, 0.48)');
  topVig.addColorStop(1, 'rgba(6, 9, 18, 0)');
  ctx.fillStyle = topVig;
  ctx.fillRect(padX, stageY, innerW, 110);

  // Floating visionOS Glass Pills in top corners (keeps 3D island base 100% unobstructed)
  const pillTopY = stageY + 26;
  const leftStageLabel = '3D Contribution Skyline  ·  53 Weeks';
  ctx.font = `500 17px ${SF_TEXT}`;
  const leftPillW = Math.round(ctx.measureText(leftStageLabel).width + 58);
  ctx.fillStyle = 'rgba(12, 15, 24, 0.66)';
  ctx.beginPath();
  ctx.roundRect(padX + 26, pillTopY, leftPillW, 42, 21);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.stroke();

  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(padX + 48, pillTopY + 21, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(245, 245, 247, 0.92)';
  ctx.fillText(leftStageLabel, padX + 63, pillTopY + 22);

  if (wrapped.heatmap.peakDay && wrapped.heatmap.peakDay.count > 0) {
    const rightStageLabel = `Peak Tower  ·  ${wrapped.heatmap.peakDay.count} commits on ${formatPrettyMonthDay(wrapped.heatmap.peakDay.date)}`;
    ctx.font = `500 17px ${SF_TEXT}`;
    const rightPillW = Math.round(ctx.measureText(rightStageLabel).width + 42);
    const rpX = padX + innerW - 26 - rightPillW;
    ctx.fillStyle = 'rgba(12, 15, 24, 0.66)';
    ctx.beginPath();
    ctx.roundRect(rpX, pillTopY, rightPillW, 42, 21);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(245, 245, 247, 0.88)';
    ctx.fillText(rightStageLabel, rpX + 21, pillTopY + 22);
  }
  ctx.restore();

  // Specular glass bezel on 3D stage
  const stageRim = ctx.createLinearGradient(0, stageY, 0, stageY + stageH);
  stageRim.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  stageRim.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
  stageRim.addColorStop(1, 'rgba(255, 255, 255, 0.14)');
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = stageRim;
  ctx.beginPath();
  ctx.roundRect(padX, stageY, innerW, stageH, 40);
  ctx.stroke();

  // 6. Apple Keynote Asymmetrical Bento Grid
  const gap = 24;

  // --- Bento Row 1 (y = 956, h = 284): 820px + 556px ---
  const r1Y = 956;
  const r1H = 284;
  const t1AW = 820;
  const t1BW = innerW - t1AW - gap; // 556

  drawAppleBentoTile(ctx, padX, r1Y, t1AW, r1H, 36, '#34d399');
  drawAppleBentoTile(ctx, padX + t1AW + gap, r1Y, t1BW, r1H, 36, accent);

  // Tile 1A Left: Total Contributions
  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText('TOTAL CONTRIBUTIONS', padX + 38, r1Y + 46);

  const contribGrad = ctx.createLinearGradient(0, r1Y + 72, 0, r1Y + 186);
  contribGrad.addColorStop(0, '#ffffff');
  contribGrad.addColorStop(1, '#86efac');
  ctx.fillStyle = contribGrad;
  ctx.font = `700 94px ${SF_DISPLAY}`;
  const contribStr = wrapped.heatmap.totalContributions.toLocaleString();
  ctx.fillText(truncateTextToWidth(ctx, contribStr, 420), padX + 36, r1Y + 142);

  ctx.font = `600 21px ${SF_TEXT}`;
  const activePart = `${wrapped.heatmap.activeDays} active days`;
  ctx.fillStyle = '#4ade80';
  ctx.fillText(activePart, padX + 38, r1Y + 232);
  const actW = ctx.measureText(activePart).width;
  ctx.fillStyle = 'rgba(235, 235, 245, 0.54)';
  ctx.font = `400 21px ${SF_TEXT}`;
  ctx.fillText(`  ·  ${wrapped.consistencyPct}% consistency`, padX + 38 + actW, r1Y + 232);

  // Vertical divider inside Tile 1A
  const divX = padX + 492;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(divX, r1Y + 38);
  ctx.lineTo(divX, r1Y + r1H - 38);
  ctx.stroke();

  // Tile 1A Right: Quarterly Cadence Bars (Q1..Q4)
  ctx.fillStyle = 'rgba(235, 235, 245, 0.46)';
  ctx.font = `600 13px ${SF_TEXT}`;
  ctx.fillText('QUARTERLY CADENCE', divX + 34, r1Y + 46);

  const maxQ = Math.max(1, ...wrapped.quarters.map((q) => q.count));
  const qStartX = divX + 34;
  const qColW = 54;
  const qGap = 16;
  const trackTop = r1Y + 94;
  const trackH = 114;

  wrapped.quarters.slice(0, 4).forEach((q, idx) => {
    const qx = qStartX + idx * (qColW + qGap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(qx, trackTop, qColW, trackH, 12);
    ctx.fill();

    const fillH = Math.max(14, Math.round((q.count / maxQ) * trackH));
    const qGrad = ctx.createLinearGradient(0, trackTop + trackH - fillH, 0, trackTop + trackH);
    qGrad.addColorStop(0, '#6ee7b7');
    qGrad.addColorStop(1, '#10b981');
    ctx.fillStyle = qGrad;
    ctx.beginPath();
    ctx.roundRect(qx, trackTop + trackH - fillH, qColW, fillH, 12);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(245, 245, 247, 0.85)';
    ctx.font = `600 14px ${SF_MONO}`;
    ctx.fillText(String(q.count), qx + qColW / 2, trackTop - 14);

    ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
    ctx.font = `600 14px ${SF_TEXT}`;
    ctx.fillText(`Q${idx + 1}`, qx + qColW / 2, trackTop + trackH + 22);
    ctx.textAlign = 'left';
  });

  // Tile 1B: Longest Streak
  const t1BX = padX + t1AW + gap;
  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText('LONGEST DAILY STREAK', t1BX + 38, r1Y + 46);

  const streakGrad = ctx.createLinearGradient(0, r1Y + 72, 0, r1Y + 186);
  streakGrad.addColorStop(0, '#ffffff');
  streakGrad.addColorStop(1, '#fde68a');
  ctx.fillStyle = streakGrad;
  ctx.font = `700 94px ${SF_DISPLAY}`;
  const streakNum = String(wrapped.heatmap.longestStreak);
  ctx.fillText(streakNum, t1BX + 36, r1Y + 142);
  const stNumW = ctx.measureText(streakNum).width;

  ctx.fillStyle = 'rgba(235, 235, 245, 0.52)';
  ctx.font = `500 38px ${SF_DISPLAY}`;
  ctx.fillText(wrapped.heatmap.longestStreak === 1 ? 'day' : 'days', t1BX + 50 + stNumW, r1Y + 154);

  ctx.fillStyle = 'rgba(235, 235, 245, 0.58)';
  ctx.font = `400 21px ${SF_TEXT}`;
  const streakSub = `${wrapped.busiestWeekday.name}s lead  ·  ${wrapped.weekendSharePct}% weekend craft`;
  ctx.fillText(truncateTextToWidth(ctx, streakSub, t1BW - 76), t1BX + 38, r1Y + 232);

  // --- Bento Row 2 (y = 1264, h = 240): 3-Column Bento (450 + 450 + 452) ---
  const r2Y = 1264;
  const r2H = 240;
  const colW = 450;
  const col3W = innerW - colW * 2 - gap * 2; // 452

  const c1X = padX;
  const c2X = padX + colW + gap;
  const c3X = c2X + colW + gap;

  drawAppleBentoTile(ctx, c1X, r2Y, colW, r2H, 36, '#38bdf8');
  drawAppleBentoTile(ctx, c2X, r2Y, colW, r2H, 36, accent);
  drawAppleBentoTile(ctx, c3X, r2Y, col3W, r2H, 36, secondaryTone);

  // Tile 2A: Peak Season
  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText('PEAK SEASON', c1X + 36, r2Y + 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 54px ${SF_DISPLAY}`;
  ctx.fillText(truncateTextToWidth(ctx, wrapped.busiestMonth.name, colW - 72), c1X + 36, r2Y + 114);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = `600 21px ${SF_TEXT}`;
  ctx.fillText(`${wrapped.busiestMonth.count.toLocaleString()} contributions`, c1X + 36, r2Y + 168);

  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `400 18px ${SF_TEXT}`;
  ctx.fillText(`Highest monthly output in ${wrapped.year}`, c1X + 36, r2Y + 201);

  // Tile 2B: Persona Editorial Note
  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText('BUILDER SIGNATURE', c2X + 36, r2Y + 44);

  ctx.fillStyle = accent;
  ctx.font = `600 22px ${SF_DISPLAY}`;
  ctx.fillText(truncateTextToWidth(ctx, wrapped.persona.badge, colW - 72), c2X + 36, r2Y + 88);

  ctx.fillStyle = 'rgba(245, 245, 247, 0.84)';
  ctx.font = `400 20px ${SF_TEXT}`;
  const taglineLines = wrapCanvasLines(ctx, wrapped.persona.tagline, colW - 72, 3);
  taglineLines.forEach((line, idx) => {
    ctx.fillText(line, c2X + 36, r2Y + 132 + idx * 30);
  });

  // Tile 2C: Crown Repository & Open Source Impact
  const crownRepo = wrapped.topRepos[0]?.name;
  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText(crownRepo ? 'FLAGSHIP REPOSITORY' : 'OPEN SOURCE FOOTPRINT', c3X + 36, r2Y + 44);

  ctx.fillStyle = '#ffffff';
  const repoHero = crownRepo || `${wrapped.publicRepos} Repositories`;
  const repoFontPx = repoHero.length > 22 ? 26 : repoHero.length > 16 ? 30 : 36;
  ctx.font = `700 ${repoFontPx}px ${SF_DISPLAY}`;
  ctx.fillText(truncateTextToWidth(ctx, repoHero, col3W - 72), c3X + 36, r2Y + 108);

  if (wrapped.totalStars > 0) {
    drawStarGlyph(ctx, c3X + 46, r2Y + 166, 10, 4.5, '#fcd34d');
    ctx.fillStyle = '#fde68a';
    ctx.font = `600 21px ${SF_TEXT}`;
    ctx.fillText(`${wrapped.totalStars.toLocaleString()} GitHub stars`, c3X + 65, r2Y + 168);
  } else {
    ctx.fillStyle = '#c4b5fd';
    ctx.font = `600 21px ${SF_TEXT}`;
    ctx.fillText(`${wrapped.heatmap.maxDailyCount} max daily commits`, c3X + 36, r2Y + 168);
  }

  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `400 18px ${SF_TEXT}`;
  ctx.fillText(
    wrapped.publicRepos > 0
      ? `Across ${wrapped.publicRepos} public repositories`
      : `${wrapped.year} GitHub contribution graph`,
    c3X + 36,
    r2Y + 201,
  );

  // --- Bento Row 3 (y = 1528, h = 232): Full-Width Apple Storage-Style Language Spectrum ---
  const r3Y = 1528;
  const r3H = 232;
  drawAppleBentoTile(ctx, padX, r3Y, innerW, r3H, 36);

  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `600 15px ${SF_TEXT}`;
  ctx.fillText('LANGUAGE SPECTRUM  ·  TECH DNA', padX + 38, r3Y + 44);

  const langs =
    wrapped.topLanguages.length > 0
      ? wrapped.topLanguages
      : [{ name: 'Git Contributions', count: 1, sharePct: 100, color: '#34d399' }];

  if (wrapped.topLanguages.length > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(245, 245, 247, 0.78)';
    ctx.font = `500 18px ${SF_TEXT}`;
    ctx.fillText(
      `Primary Stack  ·  ${langs[0].name} (${langs[0].sharePct}%)`,
      padX + innerW - 38,
      r3Y + 44,
    );
    ctx.textAlign = 'left';
  }

  // Segmented bar with crisp 6px dark separators & subtle top gloss
  const barX = padX + 38;
  const barY = r3Y + 80;
  const barW = innerW - 76; // 1324
  const barH = 26;
  const segGap = langs.length > 1 ? 6 : 0;
  const usableBarW = barW - segGap * (langs.length - 1);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 13);
  ctx.clip();

  let segCursor = barX;
  langs.forEach((l, idx) => {
    const segW =
      idx === langs.length - 1
        ? barX + barW - segCursor
        : Math.max(22, Math.round((l.sharePct / 100) * usableBarW));
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.roundRect(segCursor, barY, segW, barH, 7);
    ctx.fill();

    // Subtle top specular sheen on each segment
    const gloss = ctx.createLinearGradient(0, barY, 0, barY + barH);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    gloss.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
    gloss.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    ctx.fillStyle = gloss;
    ctx.fillRect(segCursor, barY, segW, barH);

    segCursor += segW + segGap;
  });
  ctx.restore();

  // Frosted language legend pills
  let pillCursor = barX;
  const legPillY = r3Y + 138;
  const legPillH = 50;
  for (const l of langs.slice(0, 5)) {
    const nameStr = l.name;
    const pctStr = wrapped.topLanguages.length > 0 ? `${l.sharePct}%` : `${wrapped.heatmap.activeDays}d`;
    ctx.font = `600 20px ${SF_TEXT}`;
    const nw = ctx.measureText(nameStr).width;
    ctx.font = `500 19px ${SF_MONO}`;
    const pw = ctx.measureText(pctStr).width;
    const totalPillW = Math.round(nw + pw + 66);
    if (pillCursor + totalPillW > barX + barW) break;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.beginPath();
    ctx.roundRect(pillCursor, legPillY, totalPillW, legPillH, 25);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.stroke();

    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.arc(pillCursor + 22, legPillY + legPillH / 2, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f5f5f7';
    ctx.font = `600 20px ${SF_TEXT}`;
    ctx.fillText(nameStr, pillCursor + 37, legPillY + legPillH / 2 + 1);

    ctx.fillStyle = 'rgba(235, 235, 245, 0.52)';
    ctx.font = `500 18px ${SF_MONO}`;
    ctx.fillText(pctStr, pillCursor + 46 + nw, legPillY + legPillH / 2 + 1);

    pillCursor += totalPillW + 14;
  }

  // 7. Minimalist Apple Footer Signature (y = 1794..1908)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 1794);
  ctx.lineTo(padX + innerW, 1794);
  ctx.stroke();

  ctx.fillStyle = '#f5f5f7';
  ctx.font = `600 25px ${SF_DISPLAY}`;
  ctx.fillText(`Unwrap your ${wrapped.year} GitHub Skyline in 3D.`, padX, 1844);

  ctx.fillStyle = 'rgba(235, 235, 245, 0.48)';
  ctx.font = `400 20px ${SF_TEXT}`;
  ctx.fillText('Interactive WebGL floating world  ·  Free, zero sign-in', padX, 1882);

  // Dark Titanium URL Pill on right
  const urlText = `${host}/wrapped`;
  ctx.font = `600 21px ${SF_MONO}`;
  const urlTextW = ctx.measureText(urlText).width;
  const urlPillW = Math.round(urlTextW + 78);
  const urlPillH = 60;
  const urlPillX = padX + innerW - urlPillW;
  const urlPillY = 1832;

  const pillFill = ctx.createLinearGradient(urlPillX, urlPillY, urlPillX, urlPillY + urlPillH);
  pillFill.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  pillFill.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  ctx.fillStyle = pillFill;
  ctx.beginPath();
  ctx.roundRect(urlPillX, urlPillY, urlPillW, urlPillH, 30);
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.fillText(urlText, urlPillX + 26, urlPillY + urlPillH / 2 + 1);
  drawNorthEastArrow(
    ctx,
    urlPillX + 38 + urlTextW,
    urlPillY + urlPillH / 2 - 7,
    13,
    'rgba(245, 245, 247, 0.85)',
  );

  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode Wrapped Card PNG.');

  const filename = `gitvillage-${wrapped.username.toLowerCase()}-${wrapped.year}-wrapped.png`;
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function capturePostcardPng(
  sourceCanvas: HTMLCanvasElement,
  graph: RepoVillageGraph,
  heatmap?: GitHubHeatmapData | null,
): Promise<string> {
  const w = Math.max(960, sourceCanvas.width);
  const h = Math.max(540, sourceCanvas.height);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  drawWatermarkOverlay(ctx, w, h, graph, heatmap);

  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode postcard PNG.');

  const filename = `gitvillage-${sanitizeFileSlug(graph, heatmap)}-postcard.png`;
  triggerBlobDownload(blob, filename);
  return filename;
}

function pickSupportedVideoMime(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;

  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return null;
}

export function isVideoCaptureSupported(): boolean {
  return pickSupportedVideoMime() !== null;
}

export async function recordVillageVideoClip(
  sourceCanvas: HTMLCanvasElement,
  graph: RepoVillageGraph,
  options: {
    durationMs: number;
    labelSuffix: string;
    heatmap?: GitHubHeatmapData | null;
    wrapped?: GitHubWrappedData | null;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<{ filename: string; ext: 'mp4' | 'webm' }> {
  const chosen = pickSupportedVideoMime();
  if (!chosen) {
    throw new Error('Video recording is not supported in this browser.');
  }

  // Cap recording surface cleanly to 1920x1080 preserving exact aspect ratio (even dimensions for H.264)
  const aspect = sourceCanvas.width / Math.max(1, sourceCanvas.height);
  const maxW = Math.min(1920, Math.max(960, sourceCanvas.width));
  const compW = Math.floor(maxW / 2) * 2;
  const compH = Math.max(540, Math.floor(compW / aspect / 2) * 2);

  const compCanvas = document.createElement('canvas');
  compCanvas.width = compW;
  compCanvas.height = compH;
  const ctx = compCanvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize video compositor canvas.');
  }

  const stream = compCanvas.captureStream(60);
  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mimeType,
    videoBitsPerSecond: 8_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  let rafId = 0;
  let stopped = false;
  const startAt = performance.now();
  const durationMs = Math.max(1500, options.durationMs);

  const pumpFrame = () => {
    if (stopped) return;
    ctx.drawImage(sourceCanvas, 0, 0, compW, compH);
    drawWatermarkOverlay(ctx, compW, compH, graph, options.heatmap, options.wrapped);
    const elapsed = performance.now() - startAt;
    const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
    options.onProgress?.(pct);

    if (elapsed >= durationMs) {
      stopped = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      return;
    }
    rafId = window.requestAnimationFrame(pumpFrame);
  };

  const onAbort = () => {
    stopped = true;
    window.cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };
  options.signal?.addEventListener('abort', onAbort, { once: true });

  const donePromise = new Promise<{ filename: string; ext: 'mp4' | 'webm' }>((resolve, reject) => {
    recorder.onerror = () => {
      reject(new Error('Video recorder encountered an encoding error.'));
    };
    recorder.onstop = () => {
      window.cancelAnimationFrame(rafId);
      for (const track of stream.getTracks()) track.stop();

      if (options.signal?.aborted) {
        reject(new DOMException('Recording cancelled', 'AbortError'));
        return;
      }

      const blob = new Blob(chunks, { type: chosen.mimeType });
      const filename = `gitvillage-${sanitizeFileSlug(graph, options.heatmap, options.wrapped)}-${options.labelSuffix}.${chosen.ext}`;
      triggerBlobDownload(blob, filename);
      resolve({ filename, ext: chosen.ext });
    };
  });

  recorder.start(200);
  pumpFrame();

  return donePromise;
}
