import axios from 'axios';
import { API_BASE } from '../config';

function authHeaders() {
  const token = localStorage.getItem('token');
  return { Authorization: `Bearer ${token}` };
}

export async function uploadEmailImageFile(file, workspaceId) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await axios.post(
    `${API_BASE}/workspaces/${workspaceId}/email-assets`,
    formData,
    { headers: authHeaders() },
  );
  return res.data?.data?.[0] || null;
}

export async function uploadEmailImageBlob(blob, workspaceId) {
  const asset = await uploadEmailImageFile(blob, workspaceId);
  if (!asset?.src) {
    throw new Error('Upload returned no image URL');
  }
  return asset.src;
}

export async function fetchEmailGalleryAssets(workspaceId) {
  const res = await axios.get(
    `${API_BASE}/workspaces/${workspaceId}/email-assets`,
    { headers: authHeaders() },
  );
  return res.data?.data || [];
}

export async function deleteEmailGalleryAsset(workspaceId, assetId) {
  await axios.delete(
    `${API_BASE}/workspaces/${workspaceId}/email-assets/${encodeURIComponent(assetId)}`,
    { headers: authHeaders() },
  );
}
