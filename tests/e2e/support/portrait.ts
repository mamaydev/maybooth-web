import type { Page } from '@playwright/test';

/**
 * Potret sintetis untuk uji latar. Bukan foto orang nyata dan tidak disimpan
 * sebagai berkas; dibuat di halaman lalu diunggah sebagai PNG.
 *
 * Model MediaPipe mendeteksi bentuk ini pada spike S3 (cakupan ±0,355), jadi
 * jalur latar aktif bisa diuji di CI tanpa fixture potret berlisensi.
 */
export async function syntheticPortraitBuffer(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }

    const skin = '#d9a47c';
    const skinShadow = '#a86f4f';
    const hair = '#2b211c';
    const shirt = '#3f5b6b';

    const background = context.createRadialGradient(300, 180, 40, 300, 420, 620);
    background.addColorStop(0, '#b8c7d6');
    background.addColorStop(1, '#4b5c6b');
    context.fillStyle = background;
    context.fillRect(0, 0, 600, 800);

    const body = context.createLinearGradient(0, 520, 0, 800);
    body.addColorStop(0, shirt);
    body.addColorStop(1, '#1d2a33');
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(300, 860, 270, 230, 0, Math.PI, Math.PI * 2);
    context.fill();

    const headY = 360;
    const headRX = 135;
    const headRY = 168;

    const neck = context.createLinearGradient(250, 470, 350, 560);
    neck.addColorStop(0, skin);
    neck.addColorStop(1, skinShadow);
    context.fillStyle = neck;
    context.fillRect(300 - headRX * 0.42, headY + headRY * 0.7, headRX * 0.84, headRY * 0.9);

    for (const side of [-1, 1]) {
      context.fillStyle = skinShadow;
      context.beginPath();
      context.ellipse(
        300 + side * headRX * 0.95,
        headY + 10,
        headRX * 0.18,
        headRY * 0.24,
        0,
        0,
        Math.PI * 2
      );
      context.fill();
    }

    const face = context.createRadialGradient(
      300 - headRX * 0.3,
      headY - headRY * 0.3,
      headRX * 0.1,
      300,
      headY,
      headRX * 1.2
    );
    face.addColorStop(0, '#f0c4a0');
    face.addColorStop(0.55, skin);
    face.addColorStop(1, skinShadow);
    context.fillStyle = face;
    context.beginPath();
    context.ellipse(300, headY, headRX, headRY, 0, 0, Math.PI * 2);
    context.fill();

    const hairGradient = context.createLinearGradient(180, 180, 430, 520);
    hairGradient.addColorStop(0, hair);
    hairGradient.addColorStop(1, '#0f0c0a');
    context.fillStyle = hairGradient;
    context.beginPath();
    context.ellipse(
      300,
      headY - headRY * 0.55,
      headRX * 1.06,
      headRY * 0.72,
      0,
      Math.PI,
      Math.PI * 2
    );
    context.fill();
    for (const side of [-1, 1]) {
      context.beginPath();
      context.ellipse(
        300 + side * headRX * 0.92,
        headY - headRY * 0.12,
        headRX * 0.2,
        headRY * 0.55,
        side * 0.12,
        0,
        Math.PI * 2
      );
      context.fill();
    }

    const eyeY = headY - headRY * 0.12;
    const eyeDX = headRX * 0.36;
    const eyeRX = headRX * 0.17;
    const eyeRY = headRY * 0.09;
    const eyeWhite = context.createLinearGradient(0, eyeY - eyeRY, 0, eyeY + eyeRY);
    eyeWhite.addColorStop(0, '#f7f3ee');
    eyeWhite.addColorStop(1, '#d8d0c8');

    for (const side of [-1, 1]) {
      context.fillStyle = eyeWhite;
      context.beginPath();
      context.ellipse(300 + side * eyeDX, eyeY, eyeRX, eyeRY, 0, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = '#5b4334';
      context.beginPath();
      context.arc(300 + side * eyeDX, eyeY + 1, eyeRY * 0.82, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = '#1c1410';
      context.beginPath();
      context.arc(300 + side * eyeDX, eyeY + 1, eyeRY * 0.4, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = 'rgba(255, 255, 255, 0.85)';
      context.beginPath();
      context.arc(
        300 + side * eyeDX - eyeRY * 0.2,
        eyeY - eyeRY * 0.25,
        eyeRY * 0.14,
        0,
        Math.PI * 2
      );
      context.fill();

      context.strokeStyle = '#3a2a20';
      context.lineWidth = Math.max(4, headRX * 0.035);
      context.beginPath();
      context.arc(
        300 + side * eyeDX,
        eyeY - eyeRY * 0.7,
        eyeRX * 1.15,
        Math.PI * 1.1,
        Math.PI * 1.9
      );
      context.stroke();
    }

    context.strokeStyle = skinShadow;
    context.lineWidth = Math.max(4, headRX * 0.03);
    context.beginPath();
    context.moveTo(300 - headRX * 0.04, eyeY + headRY * 0.05);
    context.quadraticCurveTo(
      300 + headRX * 0.08,
      eyeY + headRY * 0.22,
      300 - headRX * 0.02,
      eyeY + headRY * 0.3
    );
    context.stroke();

    const lipY = headY + headRY * 0.42;
    context.fillStyle = '#9a4f4a';
    context.beginPath();
    context.ellipse(300, lipY, headRX * 0.22, headRY * 0.055, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#6f3432';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(300 - headRX * 0.2, lipY);
    context.quadraticCurveTo(300, lipY + headRY * 0.04, 300 + headRX * 0.2, lipY);
    context.stroke();

    for (const side of [-1, 1]) {
      const blush = context.createRadialGradient(
        300 + side * headRX * 0.62,
        headY + headRY * 0.18,
        4,
        300 + side * headRX * 0.62,
        headY + headRY * 0.18,
        headRX * 0.28
      );
      blush.addColorStop(0, 'rgba(190, 90, 80, 0.22)');
      blush.addColorStop(1, 'rgba(190, 90, 80, 0)');
      context.fillStyle = blush;
      context.beginPath();
      context.arc(
        300 + side * headRX * 0.62,
        headY + headRY * 0.18,
        headRX * 0.28,
        0,
        Math.PI * 2
      );
      context.fill();
    }

    for (let index = 0; index < 2400; index += 1) {
      const x = (index * 97) % 600;
      const y = (index * 53) % 800;
      context.fillStyle =
        index % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.025)';
      context.fillRect(x, y, 1, 1);
    }

    return canvas.toDataURL('image/png');
  });

  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}
