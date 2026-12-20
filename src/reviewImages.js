import JSZip from 'jszip';

const DB_NAME = 'genjintai-review-images-v1';
const STORE = 'images';
const REF = /review-image:([a-f0-9-]+)/g;

const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const transact = async (mode, action) => {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

export const imageIds = text => [...new Set([...String(text || '').matchAll(REF)].map(match => match[1]))];
export const saveReviewImage = async (memberId, file) => {
  if (!file.type.startsWith('image/')) throw new Error('只能粘贴图片。');
  const id = crypto.randomUUID();
  await transact('readwrite', store => store.put({ blob: file, type: file.type, memberId: String(memberId) }, id));
  return id;
};
export const getReviewImage = (memberId, id) => transact('readonly', store => store.get(id)).then(record =>
  record?.memberId === String(memberId) ? record : null
);
export const deleteReviewImages = async (memberId, text) => {
  for (const id of imageIds(text)) {
    if (await getReviewImage(memberId, id)) await transact('readwrite', store => store.delete(id));
  }
};

const extension = type => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg' })[type] || 'png';
const downloadBlob = (name, blob) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

export const exportReviewMarkdown = async (name, markdown, memberId) => {
  const ids = imageIds(markdown);
  if (!ids.length) {
    downloadBlob(name, new Blob(['\ufeff', markdown], { type: 'text/markdown;charset=utf-8' }));
    return 'md';
  }
  const zip = new JSZip();
  let result = markdown;
  for (const id of ids) {
    const record = await getReviewImage(memberId, id);
    if (!record) throw new Error(`缺少本机图片 ${id}，请在原设备导出。`);
    const path = `images/${id}.${extension(record.type)}`;
    zip.file(path, record.blob);
    result = result.replaceAll(`review-image:${id}`, path);
  }
  zip.file(name, `\ufeff${result}`);
  downloadBlob(name.replace(/\.md$/i, '.zip'), await zip.generateAsync({ type: 'blob' }));
  return 'zip';
};
