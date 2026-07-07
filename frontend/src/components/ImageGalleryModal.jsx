import React, { useEffect, useState } from 'react';
import { FiTrash2, FiX } from 'react-icons/fi';
import { deleteEmailGalleryAsset, fetchEmailGalleryAssets } from '../email-editor/emailAssets';

export default function ImageGalleryModal({ workspaceId, onClose, onSelect }) {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadAssets = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchEmailGalleryAssets(workspaceId);
      setAssets(list);
    } catch {
      setError('Failed to load image gallery');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssets();
  }, [workspaceId]);

  const handleDelete = async (asset) => {
    if (!window.confirm('Delete this image from your gallery?')) return;
    setDeletingId(asset.id);
    try {
      await deleteEmailGalleryAsset(workspaceId, asset.id);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
    } catch {
      window.alert('Failed to delete image');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1200 }} onClick={onClose}>
      <div className="luxury-modal luxury-modal--wide email-gallery-modal" onClick={(e) => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3 className="luxury-modal-title">Image Gallery</h3>
          <button type="button" className="luxury-modal-close" onClick={onClose}><FiX /></button>
        </div>
        <div className="luxury-modal-form" style={{ paddingTop: 0 }}>
          {error && <div className="import-error-msg" style={{ marginBottom: 12 }}>{error}</div>}
          {loading ? (
            <p style={{ color: 'var(--text-muted)', padding: '24px 0' }}>Loading images…</p>
          ) : assets.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', padding: '24px 0' }}>
              No images yet. Upload images using the image block in the editor.
            </p>
          ) : (
            <div className="email-gallery-grid">
              {assets.map((asset) => (
                <div key={asset.id} className="email-gallery-item">
                  <button
                    type="button"
                    className="email-gallery-item__select"
                    onClick={() => onSelect(asset.src)}
                    title="Insert into email"
                  >
                    <img src={asset.src} alt={asset.name || 'Gallery image'} />
                  </button>
                  <button
                    type="button"
                    className="email-gallery-item__delete"
                    onClick={() => handleDelete(asset)}
                    disabled={deletingId === asset.id}
                    title="Delete image"
                  >
                    <FiTrash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="luxury-modal-actions">
            <button type="button" className="luxury-modal-cancel" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
