/**
 * Utility per il trattamento immagini e Portfolio Premium
 * Include funzioni per Watermarking automatico e ottimizzazione.
 */

/**
 * Applica un watermark testuale a un'immagine (funziona su Web/PWA)
 * @param {string} imageUri - URI dell'immagine originale
 * @param {string} text - Testo del watermark (es. "The Hair Studio")
 * @returns {Promise<string>} - URI dell'immagine con watermark (base64)
 */
export const applyWatermark = async (imageUri, text = 'The Hair Studio') => {
  if (typeof window === 'undefined') return imageUri; // Solo Web/PWA

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');

      // Disegna l'immagine originale
      ctx.drawImage(img, 0, 0);

      // Configura lo stile del watermark
      const fontSize = Math.round(canvas.width / 20);
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.fillStyle = 'rgba(201, 168, 76, 0.5)'; // Colore Gold THS con trasparenza
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';

      // Disegna il watermark in basso a destra
      ctx.fillText(text, canvas.width - 20, canvas.height - 20);

      // Aggiunge un sottile bordo/ombra per leggibilità
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeText(text, canvas.width - 20, canvas.height - 20);

      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = reject;
    img.src = imageUri;
  });
};
