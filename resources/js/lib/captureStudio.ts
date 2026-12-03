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

/**
 * Composites an iconic 1200x1500 (4:5 social portrait) 2026 Git Wrapped Collector Card PNG
 * combining the live 3D WebGL Skyline, Builder Persona, Hero Bento Stats, Tech DNA Languages,
 * and viral "gitvillage.on-forge.com/wrapped" callout.
 */
export async function captureWrappedCardPng(
  sourceCanvas: HTMLCanvasElement,
  wrapped: GitHubWrappedData,
): Promise<string> {
  const w = 1200;
  const h = 1500;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const host = resolvePublicHost();
  const accent = wrapped.persona.accentHex || '#fbbf24';
  const avatarImg = await loadCorsImage(wrapped.avatarUrl);

  // 1. Deep festive obsidian -> midnight indigo background
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  bgGrad.addColorStop(0, '#090b1a');
  bgGrad.addColorStop(0.5, '#111633');
  bgGrad.addColorStop(1, '#090d1f');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Ambient radial aurora glows
  const glow1 = ctx.createRadialGradient(w * 0.82, 180, 20, w * 0.82, 180, 520);
  glow1.addColorStop(0, `${accent}44`);
  glow1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, w, h);

  const glow2 = ctx.createRadialGradient(180, h * 0.62, 20, 180, h * 0.62, 540);
  glow2.addColorStop(0, 'rgba(56, 189, 248, 0.20)');
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, w, h);

  // 2. Collector Card Outer Shell
  const cardX = 40;
  const cardY = 36;
  const cardW = w - 80;
  const cardH = h - 72;
  ctx.fillStyle = 'rgba(13, 18, 38, 0.88)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 36);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
  ctx.stroke();

  const innerX = 80;
  const innerW = w - 160; // 1040

  // 3. Top Festive Ribbon Header (y = 70..112)
  ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
  ctx.beginPath();
  ctx.roundRect(innerX, 70, 392, 42, 21);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.textBaseline = 'middle';
  ctx.font = '700 15px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`🎁 ${wrapped.year} GIT WRAPPED · 3D SKYLINE`, innerX + 20, 92);

  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'right';
  ctx.font = '600 15px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('GITVILLAGE', innerX + innerW, 92);
  ctx.textAlign = 'left';

  // 4. Developer Identity Row (y = 132..224)
  const avCx = innerX + 44;
  const avCy = 178;
  const avR = 42;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
  } else {
    const fallbackAv = ctx.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
    fallbackAv.addColorStop(0, accent);
    fallbackAv.addColorStop(1, '#3b82f6');
    ctx.fillStyle = fallbackAv;
    ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
    ctx.fillStyle = '#090d1f';
    ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((wrapped.username[0] || 'G').toUpperCase(), avCx, avCy + 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avCx, avCy, avR + 2, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 38px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
  const handleStr = truncateTextToWidth(ctx, `@${wrapped.username}`, 580);
  ctx.fillText(handleStr, innerX + 106, 164);

  const subParts: string[] = [];
  if (wrapped.displayName && wrapped.displayName.toLowerCase() !== wrapped.username.toLowerCase()) {
    subParts.push(wrapped.displayName);
  }
  if (wrapped.yearsOnGitHub) {
    subParts.push(`${wrapped.yearsOnGitHub} yr${wrapped.yearsOnGitHub === 1 ? '' : 's'} on GitHub`);
  } else {
    subParts.push(`${wrapped.year} Contribution Skyline`);
  }
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 19px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
  ctx.fillText(truncateTextToWidth(ctx, subParts.join(' · '), 580), innerX + 106, 202);

  // Chronotype pill on right
  const chronoText = `${wrapped.chronotype.emoji} ${wrapped.chronotype.label}`;
  ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
  const chronoW = Math.round(ctx.measureText(chronoText).width + 38);
  const chronoX = innerX + innerW - chronoW;
  ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
  ctx.beginPath();
  ctx.roundRect(chronoX, 156, chronoW, 42, 21);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(chronoText, chronoX + 19, 178);

  // 5. Live 3D Skyline Hero Viewport (y = 244..676, h = 432)
  const viewY = 244;
  const viewH = 432;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(innerX, viewY, innerW, viewH, 26);
  ctx.clip();

  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);
  const scale = Math.max(innerW / srcW, viewH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const drawX = innerX + (innerW - drawW) * 0.5;
  const drawY = viewY + (viewH - drawH) * 0.52;
  ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);

  // Subtle bottom gradient inside 3D viewport for badge legibility
  const viewShade = ctx.createLinearGradient(0, viewY + viewH - 120, 0, viewY + viewH);
  viewShade.addColorStop(0, 'rgba(9, 13, 31, 0)');
  viewShade.addColorStop(1, 'rgba(9, 13, 31, 0.78)');
  ctx.fillStyle = viewShade;
  ctx.fillRect(innerX, viewY + viewH - 120, innerW, 120);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(innerX + 20, viewY + viewH - 54, 386, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#6ee7b7';
  ctx.font = '600 14px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `✨ Living 3D Skyline · ${wrapped.heatmap.activeDays} active days in ${wrapped.year}`,
    innerX + 36,
    viewY + viewH - 35,
  );
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(innerX, viewY, innerW, viewH, 26);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.stroke();

  // 6. Builder Persona Showcase Banner (y = 700..862, h = 162)
  const pY = 700;
  const pH = 162;
  const pGrad = ctx.createLinearGradient(innerX, pY, innerX + innerW, pY + pH);
  pGrad.addColorStop(0, 'rgba(30, 27, 75, 0.82)');
  pGrad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.roundRect(innerX, pY, innerW, pH, 26);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = `${accent}77`;
  ctx.stroke();

  ctx.font = '56px -apple-system, BlinkMacSystemFont, "Apple Color Emoji", sans-serif';
  ctx.fillText(wrapped.persona.emoji, innerX + 30, pY + 82);

  ctx.fillStyle = accent;
  ctx.font = '700 14px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `${wrapped.year} BUILDER PERSONA · ${wrapped.persona.badge.toUpperCase()}`,
    innerX + 114,
    pY + 42,
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
  ctx.fillText(truncateTextToWidth(ctx, wrapped.persona.title, innerW - 140), innerX + 114, pY + 84);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
  ctx.fillText(truncateTextToWidth(ctx, wrapped.persona.tagline, innerW - 140), innerX + 114, pY + 126);

  // 7. 2x2 Hero Stats Bento Grid (y = 886..1178)
  const gap = 22;
  const boxW = Math.floor((innerW - gap) / 2); // 509
  const boxH = 135;
  const peakDayStr = wrapped.heatmap.peakDay
    ? `Peak day: ${wrapped.heatmap.peakDay.count} on ${wrapped.heatmap.peakDay.date}`
    : `Max single day: ${wrapped.heatmap.maxDailyCount}`;
  const crownRepo = wrapped.topRepos[0]?.name;

  const cards: Array<{
    col: number;
    row: number;
    eyebrow: string;
    value: string;
    valueColor: string;
    sub: string;
  }> = [
    {
      col: 0,
      row: 0,
      eyebrow: 'TOTAL CONTRIBUTIONS',
      value: wrapped.heatmap.totalContributions.toLocaleString(),
      valueColor: '#4ade80',
      sub: `Consistent across ${wrapped.consistencyPct}% of ${wrapped.year}`,
    },
    {
      col: 1,
      row: 0,
      eyebrow: 'LONGEST STREAK',
      value: `${wrapped.heatmap.longestStreak} days`,
      valueColor: '#fbbf24',
      sub: peakDayStr,
    },
    {
      col: 0,
      row: 1,
      eyebrow: 'GOLDEN ERA',
      value: wrapped.busiestMonth.name,
      valueColor: '#38bdf8',
      sub: `${wrapped.busiestMonth.count.toLocaleString()} contribs · Power day: ${wrapped.busiestWeekday.name}`,
    },
    {
      col: 1,
      row: 1,
      eyebrow: crownRepo ? 'CROWN REPOSITORY' : 'OPEN SOURCE IMPACT',
      value: crownRepo || (wrapped.totalStars > 0 ? `★ ${wrapped.totalStars.toLocaleString()}` : `${wrapped.weekendSharePct}% Weekend`),
      valueColor: '#f472b6',
      sub:
        wrapped.totalStars > 0
          ? `★ ${wrapped.totalStars.toLocaleString()} stars earned · ${wrapped.publicRepos} public repos`
          : `${wrapped.publicRepos > 0 ? `${wrapped.publicRepos} public repos · ` : ''}${wrapped.weekendSharePct}% weekend commits`,
    },
  ];

  for (const c of cards) {
    const bx = innerX + c.col * (boxW + gap);
    const by = 886 + c.row * (boxH + gap);
    ctx.fillStyle = 'rgba(20, 27, 52, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 22);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(c.eyebrow, bx + 24, by + 30);

    ctx.fillStyle = c.valueColor;
    ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
    ctx.fillText(truncateTextToWidth(ctx, c.value, boxW - 48), bx + 24, by + 72);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
    ctx.fillText(truncateTextToWidth(ctx, c.sub, boxW - 48), bx + 24, by + 109);
  }

  // 8. Tech DNA Bar & Top Languages (y = 1204..1326)
  const dnaY = 1204;
  ctx.fillStyle = 'rgba(20, 27, 52, 0.82)';
  ctx.beginPath();
  ctx.roundRect(innerX, dnaY, innerW, 122, 22);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 13px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('TECH DNA · TOP LANGUAGES', innerX + 24, dnaY + 28);

  const langs =
    wrapped.topLanguages.length > 0
      ? wrapped.topLanguages
      : [
          { name: 'Git Commits', count: 1, sharePct: 100, color: accent },
        ];

  const barX = innerX + 24;
  const barY = dnaY + 48;
  const barW = innerW - 48;
  const barH = 18;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 9);
  ctx.clip();
  let curX = barX;
  langs.forEach((l, idx) => {
    const segW = idx === langs.length - 1 ? barX + barW - curX : Math.max(14, Math.round((l.sharePct / 100) * barW));
    ctx.fillStyle = l.color;
    ctx.fillRect(curX, barY, segW, barH);
    curX += segW;
  });
  ctx.restore();

  let legX = barX;
  const legY = dnaY + 94;
  for (const l of langs.slice(0, 5)) {
    const txt = wrapped.topLanguages.length > 0 ? `${l.name} ${l.sharePct}%` : `${wrapped.heatmap.activeDays} active days`;
    ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
    const itemW = Math.round(ctx.measureText(txt).width + 38);
    if (legX + itemW > barX + barW) break;
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.arc(legX + 7, legY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(txt, legX + 20, legY + 1);
    legX += itemW;
  }

  // 9. Viral CTA Footer Bar (y = 1350..1428)
  const ctaY = 1350;
  const ctaH = 78;
  const ctaGrad = ctx.createLinearGradient(innerX, ctaY, innerX + innerW, ctaY + ctaH);
  ctaGrad.addColorStop(0, 'rgba(251, 191, 36, 0.18)');
  ctaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.16)');
  ctx.fillStyle = ctaGrad;
  ctx.beginPath();
  ctx.roundRect(innerX, ctaY, innerW, ctaH, 22);
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.44)';
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 19px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';
  ctx.fillText(`Unwrap your ${wrapped.year} in 3D (free, zero login)`, innerX + 26, ctaY + ctaH / 2);

  ctx.fillStyle = '#67e8f9';
  ctx.textAlign = 'right';
  ctx.font = '700 19px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${host}/wrapped`, innerX + innerW - 26, ctaY + ctaH / 2);
  ctx.textAlign = 'left';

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
