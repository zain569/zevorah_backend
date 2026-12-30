export interface BrandedEmailInput {
  title: string;
  preheader: string;
  paragraphs: string[];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function renderBrandedEmail(input: BrandedEmailInput): string {
  const paragraphs = input.paragraphs
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join('');

  return `<!doctype html>
    <html>
      <body style="margin:0;padding:32px 16px;background:#f7f4ee;font-family:Arial,sans-serif;color:#333">
        <span style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preheader)}</span>
        <main style="max-width:600px;margin:auto;background:#fff;padding:36px 28px;border:1px solid #eee6da">
          <h1 style="text-align:center;color:#a17b4c;letter-spacing:6px">ZEVORAH</h1>
          <p style="text-align:center;color:#a17b4c;font-style:italic">Where Fragrance Becomes Identity</p>
          <hr style="border:0;border-top:1px solid #eee6da">
          <h2>${escapeHtml(input.title)}</h2>
          <div style="font-size:15px;line-height:1.8">${paragraphs}</div>
          <hr style="border:0;border-top:1px solid #eee6da">
          <p style="font-size:12px;color:#888;text-align:center">ZEVORAH — Where Fragrance Becomes Identity</p>
        </main>
      </body>
    </html>`;
}
