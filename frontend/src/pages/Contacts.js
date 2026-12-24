import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { API_BASE } from '../config';
import axios from 'axios';
import { FaPlus, FaSearch, FaEdit, FaTrash, FaTag, FaUpload, FaFileCsv, FaFileExcel, FaAddressBook, FaTimes, FaGripLines, FaEllipsisV } from 'react-icons/fa';
import { FiDownload, FiX } from 'react-icons/fi';
import { useParams, useSearchParams } from 'react-router-dom';
import DataTable from 'react-data-table-component';
import * as XLSX from 'xlsx';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import { useWorkspacePermissions } from '../hooks/useWorkspacePermissions';
import { formatDate } from '../utils/dates';

const SkeletonRows = () => (
  <div className="skeleton-table">
    {[...Array(8)].map((_, i) => (
      <div key={i} className="skeleton-row">
        <div className="skeleton-cell skeleton-cell--xs" />
        <div className="skeleton-cell skeleton-cell--md" />
        <div className="skeleton-cell skeleton-cell--xl" />
        <div className="skeleton-cell skeleton-cell--md" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
        <div className="skeleton-cell skeleton-cell--sm" />
      </div>
    ))}
  </div>
);

const MAX_IMPORT_ROWS = 75000;

const TAG_COLUMN_HEADERS = [
  'tags', 'tag', 'labels', 'label', 'categories', 'category', 'groups', 'group', 'segments', 'segment',
];

const importHasTagsColumn = (headers) =>
  (headers || []).some((h) => TAG_COLUMN_HEADERS.includes(String(h || '').trim().toLowerCase()));

const REACTIVATION_BLOCKED_LABELS = {
  hard_bounce: 'Hard bounced — cannot be reactivated',
  complaint: 'Spam complaint — cannot be reactivated',
  manual: 'Unsubscribed — cannot be reactivated',
  soft_bounce: 'Soft-bounce cool-down — temporarily skipped from sends',
};

const reactivationBlockedLabel = (reason) =>
  REACTIVATION_BLOCKED_LABELS[reason] || 'Cannot be reactivated';

const DEFAULT_COLUMN_VISIBILITY = {
  phone: false,
  company: false,
  business_type: false,
  tags: true,
  status: true,
  created_at: false,
};

const TOGGLEABLE_COLUMNS = [
  { key: 'phone', label: 'Phone' },
  { key: 'company', label: 'Company' },
  { key: 'business_type', label: 'Business type' },
  { key: 'tags', label: 'Tags' },
  { key: 'status', label: 'Status' },
  { key: 'created_at', label: 'Created at' },
];

const columnVisibilityStorageKey = (workspaceId) =>
  `contacts.columnVisibility:${workspaceId}`;

const loadColumnVisibility = (workspaceId) => {
  try {
    const raw = localStorage.getItem(columnVisibilityStorageKey(workspaceId));
    if (!raw) return { ...DEFAULT_COLUMN_VISIBILITY };
    const parsed = JSON.parse(raw);
    return Object.fromEntries(
      Object.keys(DEFAULT_COLUMN_VISIBILITY).map((col) => [
        col,
        typeof parsed?.[col] === 'boolean' ? parsed[col] : DEFAULT_COLUMN_VISIBILITY[col],
      ])
    );
  } catch {
    return { ...DEFAULT_COLUMN_VISIBILITY };
  }
};

const COL_MENU_WIDTH = 220;

const ContactsColumnMenu = ({ visibility, onToggle }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocMouseDown = (e) => {
      if (triggerRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const close = () => setOpen(false);
    const onScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open && triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 4, left: Math.max(8, r.right - COL_MENU_WIDTH) });
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="row-menu__trigger"
        onClick={toggleOpen}
        aria-label="Show or hide columns"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Columns"
      >
        <FaEllipsisV />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="row-menu__dropdown"
          role="menu"
          aria-label="Visible columns"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: COL_MENU_WIDTH }}
        >
          <div className="col-menu__title">Columns</div>
          {TOGGLEABLE_COLUMNS.map((col) => (
            <label key={col.key} className="row-menu__item col-menu__check">
              <input
                type="checkbox"
                checked={!!visibility[col.key]}
                onChange={() => onToggle(col.key)}
              />
              {col.label}
            </label>
          ))}
        </div>,
        document.querySelector('.app-wrapper') || document.body
      )}
    </>
  );
};

const Contacts = () => {
  const { workspaceId } = useParams();
  const [searchParams] = useSearchParams();
  const demoMode = isDemoMode();
  const workspace = JSON.parse(localStorage.getItem('currentWorkspace') || 'null');
  const [user, setUser] = useState(null);
  const { can } = useWorkspacePermissions(user, workspaceId, workspace);
  const [contacts, setContacts] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const debounceRef = useRef(null);
  const fetchSeqRef = useRef(0);

  const [selectedTags, setSelectedTags] = useState([]);
  const initialStatus = ['active', 'inactive', 'subscribed', 'unsubscribed'].includes(searchParams.get('status'))
    ? searchParams.get('status')
    : 'all';
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [totalRows, setTotalRows] = useState(0);

  // Import state
  const [importFile, setImportFile] = useState(null);
  const [importHeaders, setImportHeaders] = useState([]);
  const [importRowCount, setImportRowCount] = useState(0);
  const [importPhase, setImportPhase] = useState(null); // null|uploading|processing|completed|failed
  const [uploadProgress, setUploadProgress] = useState(0);
  const [importStats, setImportStats] = useState({ processed: 0, total: 0, successful: 0, failed: 0 });
  const [importError, setImportError] = useState(null);
  const [importFailedErrors, setImportFailedErrors] = useState([]);
  const [importId, setImportId] = useState(null);
  const [importStuck, setImportStuck] = useState(false);
  const [cancellingImport, setCancellingImport] = useState(false);
  const [importTagIds, setImportTagIds] = useState([]);
  const pollRef = useRef(null);
  const importRowsRef = useRef([]);
  const importSessionRef = useRef(0); // incremented each import; stale callbacks check this
  const importProgressAtRef = useRef(null);
  const importLastProcessedRef = useRef(0);

  // Divider state
  const [showDivide, setShowDivide] = useState(false);
  const [divideSegments, setDivideSegments] = useState(3);
  const [dividePrefix, setDividePrefix] = useState('');
  const [dividePhase, setDividePhase] = useState(null); // null|processing|completed|failed
  const [divideError, setDivideError] = useState(null);
  const [divideStats, setDivideStats] = useState({ processed: 0, total: 0 });
  const [dividePreview, setDividePreview] = useState(null);
  const [divideSummary, setDivideSummary] = useState(null);
  const dividePollRef = useRef(null);
  const divideSessionRef = useRef(0);
  const dividePreviewDebounceRef = useRef(null);

  const [selectedRows, setSelectedRows] = useState([]);
  const [toggleCleared, setToggleCleared] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);

  // Export
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope]         = useState('page'); // 'selected'|'page'|'all'
  const [exportColumns, setExportColumns]     = useState(['first_name','last_name','email','phone','tags','status','created_at']);
  const [exportFormat, setExportFormat]       = useState('xlsx');
  const [exportLoading, setExportLoading]     = useState(false);

  // Bulk action modals
  const [showBulkTag, setShowBulkTag] = useState(false);
  const [bulkTagAction, setBulkTagAction] = useState('add');
  const [bulkTagIds, setBulkTagIds] = useState([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#6366f1');
  const [creatingTag, setCreatingTag] = useState(false);
  const [tagCreateError, setTagCreateError] = useState('');
  const [showBulkStatus, setShowBulkStatus] = useState(false);
  const [bulkStatusValue, setBulkStatusValue] = useState(true);
  const [bulkStatusNotice, setBulkStatusNotice] = useState(null);
  const [showBulkMove, setShowBulkMove] = useState(false);
  const [allWorkspaces, setAllWorkspaces] = useState([]);
  const [bulkMoveWorkspaceId, setBulkMoveWorkspaceId] = useState('');

  const emptyContactForm = () => ({
    email: '', first_name: '', last_name: '', phone: '', company: '', business_type: '', notes: '', tag_ids: [], is_active: true,
  });

  const [editingCustomFields, setEditingCustomFields] = useState({});

  const [formData, setFormData] = useState(emptyContactForm);
  const [contactFormMode, setContactFormMode] = useState(null); // 'create' | 'edit'
  const [editingContactId, setEditingContactId] = useState(null);
  const [contactFormError, setContactFormError] = useState(null);
  const [savingContact, setSavingContact] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [contactToDelete, setContactToDelete] = useState(null);

  const [editingReactivationBlocked, setEditingReactivationBlocked] = useState(false);

  const [hygiene, setHygiene] = useState(null);
  const [hygieneOpen, setHygieneOpen] = useState(false);
  const [hygieneLoading, setHygieneLoading] = useState(false);
  const [editingReactivationBlockedReason, setEditingReactivationBlockedReason] = useState(null);

  const [columnVisibility, setColumnVisibility] = useState(() =>
    loadColumnVisibility(workspaceId)
  );

  useEffect(() => {
    setColumnVisibility(loadColumnVisibility(workspaceId));
  }, [workspaceId]);

  const toggleColumnVisibility = (key) => {
    setColumnVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(columnVisibilityStorageKey(workspaceId), JSON.stringify(next));
      } catch {
        /* ignore quota / private mode */
      }
      return next;
    });
  };

  // Stop polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (dividePollRef.current) clearInterval(dividePollRef.current);
      if (dividePreviewDebounceRef.current) clearTimeout(dividePreviewDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showDivide || dividePhase) return undefined;
    const segments = Number(divideSegments);
    if (!Number.isInteger(segments) || segments < 2 || segments > 50) {
      setDividePreview(null);
      return undefined;
    }
    if (dividePreviewDebounceRef.current) clearTimeout(dividePreviewDebounceRef.current);
    dividePreviewDebounceRef.current = setTimeout(async () => {
      const token = localStorage.getItem('token');
      try {
        const res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/contacts/divide/preview`,
          { params: { segments }, headers: { Authorization: `Bearer ${token}` } }
        );
        setDividePreview(res.data);
      } catch {
        setDividePreview(null);
      }
    }, 300);
    return () => {
      if (dividePreviewDebounceRef.current) clearTimeout(dividePreviewDebounceRef.current);
    };
  }, [showDivide, divideSegments, dividePhase, workspaceId]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    axios.get(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => setUser(r.data.user ?? r.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setSearchTerm(searchInput), 300);
    return () => clearTimeout(debounceRef.current);
  }, [searchInput]);

  useEffect(() => { loadTags(); }, [workspaceId]);
  useEffect(() => { setCurrentPage(1); }, [searchTerm, selectedTags, statusFilter]);
  useEffect(() => { loadContacts(currentPage, perPage); }, [workspaceId, searchTerm, selectedTags, statusFilter, currentPage, perPage]);

  useEffect(() => {
    if (demoMode || !workspaceId) {
      setHygiene(null);
      return undefined;
    }
    let cancelled = false;
    setHygieneLoading(true);
    const token = localStorage.getItem('token');
    axios.get(`${API_BASE}/workspaces/${workspaceId}/list-hygiene`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!cancelled) setHygiene(res.data);
      })
      .catch(() => {
        if (!cancelled) setHygiene(null);
      })
      .finally(() => {
        if (!cancelled) setHygieneLoading(false);
      });
    return () => { cancelled = true; };
  }, [workspaceId, demoMode]);

  const loadContacts = async (page = currentPage, size = perPage) => {
    const token = localStorage.getItem('token');
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        search: searchTerm,
        status: statusFilter,
        tags: selectedTags.join(','),
        per_page: String(size),
      });
      const response = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/contacts?${params}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (seq !== fetchSeqRef.current) return;
      setContacts(response.data.data ?? []);
      setTotalRows(response.data.total || 0);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Failed to load contacts');
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  };

  const loadTags = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/tags`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setTags(response.data);
    } catch (err) {}
  };

  const closeBulkTagModal = () => {
    setShowBulkTag(false);
    setNewTagName('');
    setNewTagColor('#6366f1');
    setTagCreateError('');
  };

  const closeContactForm = () => {
    setContactFormMode(null);
    setEditingContactId(null);
    setEditingCustomFields({});
    setEditingReactivationBlocked(false);
    setEditingReactivationBlockedReason(null);
    setContactFormError(null);
    setShowCreate(false);
    setNewTagName('');
    setNewTagColor('#6366f1');
    setTagCreateError('');
  };

  const openCreateForm = () => {
    setFormData(emptyContactForm());
    setEditingContactId(null);
    setContactFormError(null);
    setContactFormMode('create');
    setShowCreate(true);
  };

  const openEditForm = (contact) => {
    const custom = contact.custom_fields || {};
    setFormData({
      email: contact.email || '',
      first_name: contact.first_name || '',
      last_name: contact.last_name || '',
      phone: contact.phone || '',
      company: custom.company || '',
      business_type: custom.business_type || '',
      notes: contact.notes || '',
      tag_ids: (contact.tags || []).map(t => t.id),
      is_active: contact.is_active !== false,
    });
    setEditingCustomFields(custom);
    setEditingContactId(contact.id);
    setEditingReactivationBlocked(!!contact.reactivation_blocked);
    setEditingReactivationBlockedReason(contact.reactivation_blocked_reason || null);
    setContactFormError(null);
    setContactFormMode('edit');
    setShowCreate(true);
  };

  const handleCreateTag = async (e) => {
    e.preventDefault();
    const name = newTagName.trim();
    if (!name) return;
    setCreatingTag(true);
    setTagCreateError('');
    const token = localStorage.getItem('token');
    try {
      const response = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/tags`,
        { name, color: newTagColor },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const created = response.data;
      setTags(prev => [...prev, created]);
      if (showBulkTag) {
        setBulkTagIds(prev => [...prev, created.id]);
      }
      if (showCreate) {
        setFormData(f => ({ ...f, tag_ids: [...f.tag_ids, created.id] }));
      }
      if (showImport && !importHasTagsColumn(importHeaders)) {
        setImportTagIds(prev => prev.includes(created.id) ? prev : [...prev, created.id]);
      }
      setNewTagName('');
      setNewTagColor('#6366f1');
    } catch (err) {
      setTagCreateError(err.response?.data?.errors?.name?.[0] || err.response?.data?.message || 'Could not create tag.');
    } finally {
      setCreatingTag(false);
    }
  };

  const buildContactPayload = (data, baseCustomFields = {}) => {
    const { company, business_type, is_active, tag_ids, ...core } = data;
    const custom_fields = { ...baseCustomFields };
    if (company) custom_fields.company = company;
    else delete custom_fields.company;
    if (business_type) custom_fields.business_type = business_type;
    else delete custom_fields.business_type;
    return { ...core, tag_ids, is_active, custom_fields };
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    setSavingContact(true);
    setContactFormError(null);
    try {
      const payload = buildContactPayload(formData);
      const { is_active, ...createPayload } = payload;
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/contacts`,
        createPayload,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      closeContactForm();
      setFormData(emptyContactForm());
      loadContacts();
    } catch (err) {
      const errors = err.response?.data?.errors;
      const firstField = errors && Object.values(errors)[0]?.[0];
      setContactFormError(firstField || err.response?.data?.message || 'Failed to create contact');
    } finally {
      setSavingContact(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingContactId) return;
    await performUpdate();
  };

  const performUpdate = async () => {
    if (!editingContactId) return;
    const token = localStorage.getItem('token');
    setSavingContact(true);
    setContactFormError(null);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/contacts/${editingContactId}`,
        buildContactPayload(formData, editingCustomFields),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      closeContactForm();
      setFormData(emptyContactForm());
      loadContacts();
    } catch (err) {
      const errors = err.response?.data?.errors;
      const firstField = errors && Object.values(errors)[0]?.[0];
      setContactFormError(firstField || err.response?.data?.message || 'Failed to update contact');
    } finally {
      setSavingContact(false);
    }
  };

  const resetImport = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    importRowsRef.current = [];
    setShowImport(false);
    setImportFile(null);
    setImportHeaders([]);
    setImportRowCount(0);
    setImportPhase(null);
    setUploadProgress(0);
    setImportStats({ processed: 0, total: 0, successful: 0, failed: 0 });
    setImportError(null);
    setImportFailedErrors([]);
    setImportTagIds([]);
  };

  const resetDivide = () => {
    if (dividePollRef.current) clearInterval(dividePollRef.current);
    dividePollRef.current = null;
    setShowDivide(false);
    setDividePhase(null);
    setDivideError(null);
    setDividePrefix('');
    setDivideSegments(3);
    setDividePreview(null);
    setDivideSummary(null);
    setDivideStats({ processed: 0, total: 0 });
  };

  const openDivideModal = () => {
    setDivideError(null);
    setDividePhase(null);
    setDivideSummary(null);
    setDividePrefix('');
    setDivideSegments(3);
    setDividePreview(null);
    setShowDivide(true);
  };

  const handleStartDivide = async () => {
    const prefix = dividePrefix.trim();
    const segments = Number(divideSegments);
    if (!prefix || !Number.isInteger(segments) || segments < 2 || segments > 50) return;

    if (dividePollRef.current) {
      clearInterval(dividePollRef.current);
      dividePollRef.current = null;
    }

    divideSessionRef.current += 1;
    const session = divideSessionRef.current;
    const token = localStorage.getItem('token');
    setDivideError(null);
    setDividePhase('processing');
    setDivideStats({ processed: 0, total: dividePreview?.total_contacts || 0 });

    try {
      const response = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/contacts/divide`,
        { segments, tag_prefix: prefix },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (divideSessionRef.current !== session) return;

      const divide = response.data.divide;
      setDivideStats({ processed: 0, total: divide.total_contacts || 0 });

      const intervalId = setInterval(async () => {
        if (divideSessionRef.current !== session) {
          clearInterval(intervalId);
          return;
        }
        try {
          const res = await axios.get(
            `${API_BASE}/workspaces/${workspaceId}/contacts/divide/${divide.id}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (divideSessionRef.current !== session) {
            clearInterval(intervalId);
            return;
          }
          const d = res.data;
          setDivideStats({
            processed: d.processed_contacts || 0,
            total: d.total_contacts || 0,
          });
          if (d.status === 'completed') {
            clearInterval(intervalId);
            dividePollRef.current = null;
            setDivideSummary(d);
            setDividePhase('completed');
            loadContacts();
            loadTags();
          } else if (d.status === 'failed') {
            clearInterval(intervalId);
            dividePollRef.current = null;
            setDividePhase('failed');
            setDivideError(d.error || 'Divide failed. Please try again.');
          }
        } catch {
          /* ignore transient poll errors */
        }
      }, 1500);
      dividePollRef.current = intervalId;
    } catch (err) {
      if (divideSessionRef.current !== session) return;
      setDividePhase('failed');
      setDivideError(err.response?.data?.message || 'Failed to start divide.');
    }
  };

  const handleFileSelect = (file) => {
    setImportFile(file);
    setImportError(null);
    setImportRowCount(0);
    setImportHeaders([]);
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
        importRowsRef.current = rows;
        const headers = (rows[0] || []).map(h => String(h || '').trim()).filter(Boolean);
        setImportHeaders(headers);
        if (importHasTagsColumn(headers)) setImportTagIds([]);
        const count = Math.max(0, rows.length - 1);
        setImportRowCount(count);
        if (count > MAX_IMPORT_ROWS) {
          setImportError(`This file has ${count.toLocaleString()} rows which exceeds the ${MAX_IMPORT_ROWS.toLocaleString()} row limit.`);
        }
      } catch { setImportHeaders([]); }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleSplitFile = () => {
    const allRows = importRowsRef.current;
    if (!allRows.length || !importFile) return;

    const header = allRows[0];
    const dataRows = allRows.slice(1);
    const baseName = importFile.name.replace(/\.[^/.]+$/, '');
    const remaining = dataRows.slice(MAX_IMPORT_ROWS);

    // Download part 2 (rows 75001 onward, with header)
    const wbRest = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbRest, XLSX.utils.aoa_to_sheet([header, ...remaining]), 'Contacts');
    XLSX.writeFile(wbRest, `${baseName}_part2.xlsx`);

    // Build a File object for part 1 (first 75,000 rows) to upload
    const wbFirst = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbFirst, XLSX.utils.aoa_to_sheet([header, ...dataRows.slice(0, MAX_IMPORT_ROWS)]), 'Contacts');
    const firstBytes = XLSX.write(wbFirst, { bookType: 'xlsx', type: 'array' });
    const firstFile = new File(
      [new Blob([firstBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })],
      `${baseName}_part1.xlsx`,
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
    );

    importRowsRef.current = [];
    setImportFile(firstFile);
    setImportRowCount(MAX_IMPORT_ROWS);
    setImportError(null);
  };

  const handleImport = async () => {
    if (!importFile || importError) return;

    // Stop any polling from a previous import
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }

    // Stamp this import attempt; stale async callbacks check this before touching state
    importSessionRef.current += 1;
    const session = importSessionRef.current;

    const token = localStorage.getItem('token');
    const fd = new FormData();
    fd.append('file', importFile);
    if (!importHasTagsColumn(importHeaders)) {
      importTagIds.forEach((id) => fd.append('tag_ids[]', String(id)));
    }
    setImportPhase('uploading');
    setUploadProgress(0);
    try {
      const response = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/imports`,
        fd,
        {
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (ev) => {
            if (importSessionRef.current !== session) return;
            const pct = ev.total ? Math.round((ev.loaded / ev.total) * 100) : 0;
            setUploadProgress(pct);
          },
        }
      );

      // Bail if a newer import has already started
      if (importSessionRef.current !== session) return;

      const imp = response.data.import;
      setImportId(imp.id);
      setImportStuck(false);
      setImportPhase('processing');
      setImportStats({ processed: 0, total: imp.total_rows || 0, successful: 0, failed: 0 });
      importProgressAtRef.current = Date.now();
      importLastProcessedRef.current = 0;

      const STUCK_MS = 3 * 60 * 1000;

      const intervalId = setInterval(async () => {
        // Stale interval from an old import — stop immediately
        if (importSessionRef.current !== session) { clearInterval(intervalId); return; }
        try {
          const res = await axios.get(
            `${API_BASE}/workspaces/${workspaceId}/imports/${imp.id}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (importSessionRef.current !== session) { clearInterval(intervalId); return; }
          const d = res.data;
          const processed = d.processed_rows || 0;
          if (processed !== importLastProcessedRef.current) {
            importLastProcessedRef.current = processed;
            importProgressAtRef.current = Date.now();
            setImportStuck(false);
          } else if (
            importProgressAtRef.current
            && Date.now() - importProgressAtRef.current >= STUCK_MS
          ) {
            setImportStuck(true);
          }
          setImportStats({
            processed,
            total: d.total_rows || 0,
            successful: d.successful_imports || 0,
            failed: d.failed_imports || 0,
          });
          if (d.status === 'completed') {
            clearInterval(intervalId);
            pollRef.current = null;
            setImportFailedErrors(d.errors || []);
            setImportPhase('completed');
            setImportStuck(false);
            loadContacts();
            loadTags();
          } else if (d.status === 'failed') {
            clearInterval(intervalId);
            pollRef.current = null;
            setImportPhase('failed');
            setImportStuck(false);
            setImportError(d.error_message || 'Import failed. Please check your file and try again.');
          }
        } catch { /* ignore transient poll errors */ }
      }, 1500);
      pollRef.current = intervalId;

    } catch (err) {
      if (importSessionRef.current !== session) return;
      const msg = err.response?.data?.message || 'Upload failed. Please try again.';
      setImportError(msg);
      setImportPhase('failed');
    }
  };

  const cancelImport = async () => {
    if (!importId || cancellingImport) return;
    const token = localStorage.getItem('token');
    setCancellingImport(true);
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/imports/${importId}/cancel`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      setImportPhase('failed');
      setImportStuck(false);
      setImportError('Import cancelled.');
    } catch (err) {
      setImportError(err.response?.data?.message || 'Could not cancel import.');
    } finally {
      setCancellingImport(false);
    }
  };

  const downloadFailedRows = () => {
    if (!importFailedErrors.length) return;
    const data = importFailedErrors.map(e => ({
      'Row #': e.row,
      'Email': e.email || '',
      'Error': e.error || '',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Failed Rows');
    XLSX.writeFile(wb, 'import_failed_rows.xlsx');
  };

  const downloadSuccessfulRows = () => {
    const allRows = importRowsRef.current;
    if (!allRows.length) return;
    const headers = importHeaders.length ? importHeaders : (allRows[0] || []).map(String);
    const failedEmails = new Set(importFailedErrors.map(e => String(e.email || '').toLowerCase().trim()));
    const emailColIdx = headers.findIndex(h =>
      ['email', 'e-mail', 'email address', 'emailaddress', 'mail'].includes(h.toLowerCase().trim())
    );
    const successRows = allRows.slice(1).filter(row => {
      if (emailColIdx < 0) return true;
      const email = String(row[emailColIdx] || '').toLowerCase().trim();
      return email && !failedEmails.has(email);
    });
    const sheetData = successRows.map(row => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = row[i] ?? ''; });
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Successful Rows');
    XLSX.writeFile(wb, 'import_successful_rows.xlsx');
  };

  const handleDelete = (contactId) => { setContactToDelete(contactId); setShowDeleteConfirm(true); };

  const confirmDelete = async () => {
    if (!contactToDelete) return;
    const token = localStorage.getItem('token');
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/contacts/${contactToDelete}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      loadContacts();
      setShowDeleteConfirm(false);
      setContactToDelete(null);
    } catch (err) {}
  };

  const cancelDelete = () => { setShowDeleteConfirm(false); setContactToDelete(null); };

  const handleRowSelected = (state) => setSelectedRows(state.selectedRows);
  const handleBulkDelete = () => { if (selectedRows.length === 0) return; setShowBulkDeleteConfirm(true); };

  const confirmBulkDelete = async () => {
    const token = localStorage.getItem('token');
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/contacts/bulk-delete`,
        { headers: { Authorization: `Bearer ${token}` }, data: { contact_ids: selectedRows.map(c => c.id) } }
      );
      loadContacts();
      setSelectedRows([]);
      setShowBulkDeleteConfirm(false);
      setToggleCleared(t => !t);
    } catch (err) {}
  };

  const cancelBulkDelete = () => setShowBulkDeleteConfirm(false);

  const handleBulkTag = async () => {
    if (!bulkTagIds.length) return;
    const token = localStorage.getItem('token');
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/contacts/bulk-tag`,
        { contact_ids: selectedRows.map(c => c.id), tag_ids: bulkTagIds, action: bulkTagAction },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowBulkTag(false);
      setBulkTagIds([]);
      loadContacts();
      setSelectedRows([]);
      setToggleCleared(t => !t);
    } catch {}
  };

  const handleBulkStatus = async (isActive) => {
    const token = localStorage.getItem('token');
    try {
      const response = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/contacts/bulk-status`,
        { contact_ids: selectedRows.map(c => c.id), is_active: isActive },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowBulkStatus(false);
      setBulkStatusNotice(response.data.message || null);
      loadContacts();
      setSelectedRows([]);
      setToggleCleared(t => !t);
    } catch (err) {
      setBulkStatusNotice(err.response?.data?.message || 'Failed to update contact status.');
    }
  };

  const openBulkStatusModal = () => {
    const blockedCount = selectedRows.filter(c => c.reactivation_blocked).length;
    setBulkStatusValue(blockedCount === selectedRows.length ? false : true);
    setBulkStatusNotice(null);
    setShowBulkStatus(true);
  };

  const selectedBlockedCount = selectedRows.filter(c => c.reactivation_blocked).length;
  const allSelectedBlocked = selectedRows.length > 0 && selectedBlockedCount === selectedRows.length;

  const openBulkMove = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await axios.get(`${API_BASE}/workspaces`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setAllWorkspaces((res.data.data || res.data).filter(w => String(w.id) !== String(workspaceId)));
    } catch {}
    setBulkMoveWorkspaceId('');
    setShowBulkMove(true);
  };

  const handleBulkMove = async () => {
    if (!bulkMoveWorkspaceId) return;
    const token = localStorage.getItem('token');
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/contacts/bulk-move`,
        { contact_ids: selectedRows.map(c => c.id), target_workspace_id: bulkMoveWorkspaceId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowBulkMove(false);
      setBulkMoveWorkspaceId('');
      loadContacts();
      setSelectedRows([]);
      setToggleCleared(t => !t);
    } catch {}
  };
  const toggleTagFilter = (tagId) => {
    setSelectedTags(prev => prev.includes(tagId) ? prev.filter(id => id !== tagId) : [...prev, tagId]);
  };
  const handlePerRowsChange = (newPerPage) => { setPerPage(newPerPage); setCurrentPage(1); };
  const handlePageChange = (page) => setCurrentPage(page);

  const EXPORT_COLS = [
    { key: 'first_name', label: 'First Name' },
    { key: 'last_name',  label: 'Last Name' },
    { key: 'email',      label: 'Email' },
    { key: 'phone',      label: 'Phone' },
    { key: 'tags',       label: 'Tags' },
    { key: 'status',     label: 'Status' },
    { key: 'notes',      label: 'Notes' },
    { key: 'created_at', label: 'Created Date' },
  ];

  const openExportModal = () => {
    setExportScope(selectedRows.length > 0 ? 'selected' : 'page');
    setExportColumns(['first_name','last_name','email','phone','tags','status','created_at']);
    setExportFormat('xlsx');
    setShowExportModal(true);
  };

  const rowToExportObj = (c) => {
    const obj = {};
    exportColumns.forEach(key => {
      switch (key) {
        case 'first_name': obj['First Name']   = c.first_name || ''; break;
        case 'last_name':  obj['Last Name']    = c.last_name  || ''; break;
        case 'email':      obj['Email']        = c.email      || ''; break;
        case 'phone':      obj['Phone']        = c.phone      || ''; break;
        case 'tags':       obj['Tags']         = c.tags?.map(t => t.name).join(', ') || ''; break;
        case 'status':     obj['Status']       = c.is_active ? 'Active' : 'Inactive'; break;
        case 'notes':      obj['Notes']        = c.notes      || ''; break;
        case 'created_at': obj['Created Date'] = formatDate(c.created_at); break;
        default: break;
      }
    });
    return obj;
  };

  const handleExport = async () => {
    if (exportColumns.length === 0) return;
    setExportLoading(true);
    let rows = [];
    try {
      if (exportScope === 'selected') {
        rows = selectedRows;
      } else if (exportScope === 'page') {
        rows = contacts;
      } else {
        // Fetch all matching contacts
        const token = localStorage.getItem('token');
        const params = new URLSearchParams({
          page: 1, search: searchTerm, status: statusFilter,
          tags: selectedTags.join(','), per_page: 10000
        });
        const res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/contacts?${params}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        rows = res.data.data || [];
      }
      const data = rows.map(rowToExportObj);
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
      XLSX.writeFile(wb, `contacts_${new Date().toISOString().split('T')[0]}.${exportFormat}`);
      setShowExportModal(false);
    } catch {}
    finally { setExportLoading(false); }
  };

  const hasActiveFilters = searchTerm || statusFilter !== 'all' || selectedTags.length > 0;

  const columns = [
    {
      name: 'Name',
      selector: row => `${row.first_name || ''} ${row.last_name || ''}`.trim(),
      sortable: true,
      cell: row => (
        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
          {row.first_name || row.last_name ? `${row.first_name || ''} ${row.last_name || ''}`.trim() : '—'}
        </span>
      )
    },
    {
      name: 'Email',
      selector: row => row.email,
      sortable: true,
      cell: row => <span style={{ color: 'var(--rdt-cell-color)' }}>{row.email}</span>
    },
    {
      name: 'Phone',
      selector: row => row.phone || '',
      omit: !columnVisibility.phone,
      cell: row => <span style={{ color: 'var(--text-muted)' }}>{row.phone || '—'}</span>
    },
    {
      name: 'Company',
      selector: row => row.custom_fields?.company || '',
      omit: !columnVisibility.company,
      cell: row => <span style={{ color: 'var(--text-muted)' }}>{row.custom_fields?.company || '—'}</span>
    },
    {
      name: 'Business type',
      selector: row => row.custom_fields?.business_type || '',
      omit: !columnVisibility.business_type,
      cell: row => <span style={{ color: 'var(--text-muted)' }}>{row.custom_fields?.business_type || '—'}</span>
    },
    {
      name: 'Tags',
      omit: !columnVisibility.tags,
      cell: row => (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {row.tags?.map(tag => (
            <span key={tag.id} style={{
              padding: '2px 8px', borderRadius: 20,
              backgroundColor: tag.color + '22',
              color: tag.color, border: `1px solid ${tag.color}44`,
              fontSize: 11, fontWeight: 600
            }}>{tag.name}</span>
          ))}
        </div>
      )
    },
    {
      name: 'Status',
      selector: row => row.is_active,
      sortable: true,
      omit: !columnVisibility.status,
      cell: row => {
        const blockedTitle = row.reactivation_blocked
          ? reactivationBlockedLabel(row.reactivation_blocked_reason)
          : null;

        if (row.unsubscribed_at) {
          return (
            <span
              className="badge badge--inactive"
              title={blockedTitle || `Unsubscribed on ${new Date(row.unsubscribed_at).toLocaleString()}`}
            >
              Unsubscribed
            </span>
          );
        }

        return (
          <span
            className={`badge ${row.is_active ? 'badge--active' : 'badge--inactive'}`}
            title={!row.is_active && blockedTitle ? blockedTitle : undefined}
          >
            {row.is_active ? 'Active' : 'Inactive'}
          </span>
        );
      },
      width: '130px'
    },
    {
      name: 'Created at',
      selector: row => row.created_at || '',
      sortable: true,
      omit: !columnVisibility.created_at,
      cell: row => (
        <span style={{ color: 'var(--text-muted)' }}>
          {row.created_at ? formatDate(row.created_at) : '—'}
        </span>
      ),
      width: '140px',
    },
    {
      name: 'Actions',
      cell: row => (
        <div style={{ display: 'flex', gap: 4 }}>
          <button className="row-action row-action--edit" title="Edit" onClick={() => openEditForm(row)}>
            <FaEdit />
          </button>
          <button className="row-action row-action--delete" onClick={() => handleDelete(row.id)}>
            <FaTrash />
          </button>
        </div>
      ),
      width: '90px',
      ignoreRowClick: true
    }
  ];

  const tableCustomStyles = {
    table: { style: { background: 'transparent' } },
    headRow: { style: { background: 'transparent', borderBottom: '1px solid var(--border)', minHeight: '44px' } },
    headCells: { style: { fontSize: '11.5px', fontWeight: 700, color: 'var(--rdt-head-color)', textTransform: 'uppercase', letterSpacing: '0.07em', paddingLeft: '16px', paddingRight: '8px', background: 'transparent' } },
    rows: { style: { background: 'transparent', borderBottom: '1px solid var(--rdt-row-border)', minHeight: '52px', '&:hover': { background: 'var(--bg-row-hover)' } } },
    cells: { style: { color: 'var(--rdt-cell-color)', fontSize: '14px', paddingLeft: '16px', paddingRight: '8px' } },
    pagination: {
      style: {
        background: 'transparent',
        color: 'var(--rdt-page-color)',
        borderTop: '1px solid var(--rdt-page-border)',
        fontSize: '13px',
        minHeight: '52px',
        paddingLeft: '16px',
        paddingRight: '16px',
      },
      pageButtonsStyle: {
        color: 'var(--rdt-page-color)',
        fill: 'var(--rdt-page-color)',
        backgroundColor: 'transparent',
        borderRadius: '50%',
        height: '40px',
        width: '40px',
        padding: '8px',
        '&:disabled': { opacity: 0.35 },
        '&:hover:not(:disabled)': {
          backgroundColor: 'var(--btn-sec-hover)',
          color: 'var(--text-primary)',
          fill: 'var(--text-primary)',
        },
        '&:focus': {
          outline: 'none',
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--accent)',
          fill: 'var(--accent)',
        },
      },
    },
    noData: { style: { background: 'transparent' } },
  };

  const knownFields = ['email','e-mail','name','full name','fullname','first name','firstname','last name','lastname','phone','mobile','phone mobile','tel', ...TAG_COLUMN_HEADERS];
  const importMissingTagsColumn = importHeaders.length > 0 && !importHasTagsColumn(importHeaders);

  return (
    <Layout title="Contacts">
      {/* Toolbar */}
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {totalRows.toLocaleString()} contacts
          </span>
        </div>
        <div className="page-toolbar__actions">
          {(demoMode || can('contacts.export')) && (
            <button className="btn btn--secondary btn--sm" onClick={openExportModal}>
              <FaFileExcel /> Export
            </button>
          )}
          {!demoMode && (
            <>
              <button type="button" className="btn btn--secondary btn--sm" data-tour="contacts-import" onClick={() => setShowImport(true)}>
                <FaUpload /> Import
              </button>
              {can('contacts.write') && (
                <button type="button" className="btn btn--secondary btn--sm" onClick={openDivideModal}>
                  <FaGripLines /> Divider
                </button>
              )}
              <button type="button" className="btn btn--primary btn--sm" data-tour="contacts-add" onClick={openCreateForm}>
                <FaPlus /> Add Contact
              </button>
            </>
          )}
        </div>
      </div>

      {!demoMode && (hygiene || hygieneLoading) && (
        <div className="camp-card camp-card--full camp-card--compact">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>List hygiene</strong>
              {hygieneLoading ? (
                <span>Loading…</span>
              ) : (
                <>
                  <span>Inactive: <strong style={{ color: 'var(--text-primary)' }}>{(hygiene?.inactive_contacts || 0).toLocaleString()}</strong></span>
                  <span>Suppressed: <strong style={{ color: 'var(--text-primary)' }}>{(hygiene?.suppressed_contacts || 0).toLocaleString()}</strong></span>
                  <span>Soft cool-down: <strong style={{ color: 'var(--text-primary)' }}>{(hygiene?.soft_bounce_cooldowns || 0).toLocaleString()}</strong></span>
                  <span>Bounces (30d): <strong style={{ color: 'var(--text-primary)' }}>{(hygiene?.bounces?.total || 0).toLocaleString()}</strong></span>
                </>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(hygiene?.inactive_contacts || 0) > 0 && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setStatusFilter('inactive')}
                >
                  Show inactive
                </button>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setHygieneOpen((v) => !v)}
                disabled={hygieneLoading || !hygiene}
              >
                {hygieneOpen ? 'Hide details' : 'Details'}
              </button>
            </div>
          </div>
          {hygieneOpen && hygiene && (
            <>
              <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{hygiene.advice}</p>
              {(hygiene.recent_suppressions || []).length > 0 ? (
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table className="camp-table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Reason</th>
                        <th>Seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hygiene.recent_suppressions.slice(0, 8).map((row) => (
                        <tr key={`${row.email}-${row.last_seen_at || ''}`}>
                          <td className="camp-cell">{row.email}</td>
                          <td className="camp-cell camp-cell--muted">
                            {[row.reason, row.sub_type].filter(Boolean).join(' / ') || '—'}
                            {row.expires_at ? ` · until ${formatDate(row.expires_at)}` : ''}
                          </td>
                          <td className="camp-cell camp-cell--muted" style={{ fontSize: 12 }}>
                            {row.last_seen_at ? new Date(row.last_seen_at).toLocaleString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                  No recent suppressions in this workspace.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Filter bar */}
      <div className="filter-bar">
        <div className="search-wrap">
          <FaSearch className="search-wrap__icon" />
          <input
            type="text"
            className="search-wrap__input"
            placeholder="Search by name or email…"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
          />
        </div>

        <select
          className="filter-select"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="subscribed">Subscribed</option>
          <option value="unsubscribed">Unsubscribed</option>
        </select>

        {tags.length > 0 && (
          <div className="tag-pills">
            {tags.map(tag => (
              <button
                key={tag.id}
                className={`tag-pill${selectedTags.includes(tag.id) ? ' tag-pill--active' : ''}`}
                style={{ color: selectedTags.includes(tag.id) ? tag.color : undefined, borderColor: selectedTags.includes(tag.id) ? tag.color : undefined }}
                onClick={() => toggleTagFilter(tag.id)}
              >
                <FaTag style={{ fontSize: 10 }} />
                {tag.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active filter chips */}
      {hasActiveFilters && (
        <div className="active-filters">
          <span className="active-filters__label">Filters:</span>
          {searchTerm && (
            <span className="filter-chip">
              Search: "{searchTerm}"
              <button className="filter-chip__remove" onClick={() => { setSearchInput(''); setSearchTerm(''); }}>
                <FaTimes />
              </button>
            </span>
          )}
          {statusFilter !== 'all' && (
            <span className="filter-chip">
              Status: {statusFilter}
              <button className="filter-chip__remove" onClick={() => setStatusFilter('all')}>
                <FaTimes />
              </button>
            </span>
          )}
          {selectedTags.map(tagId => {
            const tag = tags.find(t => t.id === tagId);
            return tag ? (
              <span key={tagId} className="filter-chip" style={{ borderColor: tag.color + '55', color: tag.color, background: tag.color + '15' }}>
                <FaTag style={{ fontSize: 10 }} /> {tag.name}
                <button className="filter-chip__remove" style={{ color: tag.color }} onClick={() => toggleTagFilter(tagId)}>
                  <FaTimes />
                </button>
              </span>
            ) : null;
          })}
        </div>
      )}

      {/* Background import notice */}
      {importPhase && !showImport && (
        <div className="import-bg-notice" onClick={() => setShowImport(true)}>
          {importPhase === 'processing' && (
            <>
              <span className="import-bg-notice__dot import-bg-notice__dot--pulse" />
              <span className="import-bg-notice__text import-bg-notice__text--processing">
                {importStuck
                  ? 'Import may be stuck — queue workers might be down.'
                  : <>Importing contacts…{importStats.total > 0 ? ` ${importStats.processed.toLocaleString()} / ${importStats.total.toLocaleString()} rows` : ''}</>}
              </span>
              <span className="import-bg-notice__action">View progress →</span>
            </>
          )}
          {importPhase === 'completed' && (
            <>
              <span className="import-bg-notice__dot import-bg-notice__dot--done" />
              <span className="import-bg-notice__text import-bg-notice__text--done">
                Import complete — <strong>{importStats.successful.toLocaleString()}</strong> imported
                {importStats.failed > 0 && <>, <strong className="import-bg-notice__failed">{importStats.failed.toLocaleString()}</strong> failed</>}
              </span>
              <span className="import-bg-notice__action">View &amp; download →</span>
            </>
          )}
          {importPhase === 'failed' && (
            <>
              <span className="import-bg-notice__dot import-bg-notice__dot--error" />
              <span className="import-bg-notice__text">Import failed</span>
              <span className="import-bg-notice__action">View details →</span>
            </>
          )}
        </div>
      )}
      <style>{`
        .import-bg-notice__text--processing { color: #b45309; }
        .import-bg-notice__text--done { color: #15803d; }
        .import-bg-notice__failed { color: #f87171; }
      `}</style>

      {/* Table */}
      <div className="data-surface">
        <div className="contacts-col-toolbar">
          <ContactsColumnMenu
            visibility={columnVisibility}
            onToggle={toggleColumnVisibility}
          />
        </div>
        {loading && contacts.length === 0 ? (
          <SkeletonRows />
        ) : contacts.length === 0 ? (
          <div className="empty-state">
            <FaAddressBook className="empty-state__icon" />
            <h3 className="empty-state__title">
              {hasActiveFilters ? 'No contacts match your filters' : 'No contacts yet'}
            </h3>
            <p className="empty-state__text">
              {hasActiveFilters
                ? 'Try adjusting your search or clearing filters.'
                : 'Add your first contact or import a CSV/Excel file to get started.'}
            </p>
            {!hasActiveFilters && (
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn--secondary" onClick={() => setShowImport(true)}>
                  <FaUpload /> Import File
                </button>
                <button className="btn btn--primary" onClick={openCreateForm}>
                  <FaPlus /> Add Contact
                </button>
              </div>
            )}
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={contacts}
            customStyles={tableCustomStyles}
            selectableRows
            onSelectedRowsChange={handleRowSelected}
            clearSelectedRows={toggleCleared}
            pagination
            paginationServer
            paginationTotalRows={totalRows}
            paginationPerPage={perPage}
            paginationDefaultPage={currentPage}
            paginationRowsPerPageOptions={[10, 25, 50, 100]}
            onChangeRowsPerPage={handlePerRowsChange}
            onChangePage={handlePageChange}
            progressPending={loading}
            highlightOnHover
            responsive
            theme="default"
          />
        )}
      </div>

      {/* Bulk action bar */}
      {bulkStatusNotice && (
        <div style={{
          margin: '0 0 12px',
          padding: '12px 14px',
          borderRadius: 8,
          background: 'var(--accent-soft)',
          border: '1px solid var(--border)',
          color: 'var(--text-primary)',
          fontSize: 13,
        }}>
          {bulkStatusNotice}
        </div>
      )}

      {selectedRows.length > 0 && (
        <div className="bulk-bar">
          <span className="bulk-bar__info">
            {selectedRows.length} contact{selectedRows.length !== 1 ? 's' : ''} selected
          </span>
          <div className="bulk-bar__actions">
            {(demoMode || can('contacts.export')) && (
              <button className="btn btn--secondary btn--sm" onClick={() => { setExportScope('selected'); setExportColumns(['first_name','last_name','email','phone','tags','status','created_at']); setExportFormat('xlsx'); setShowExportModal(true); }}>
                <FaFileExcel /> Export
              </button>
            )}
            <button className="btn btn--secondary btn--sm" onClick={() => { setBulkTagAction('add'); setBulkTagIds([]); setShowBulkTag(true); }}>
              <FaTag /> Tags
            </button>
            <button className="btn btn--secondary btn--sm" onClick={openBulkStatusModal}>
              Status
            </button>
            <button className="btn btn--secondary btn--sm" onClick={openBulkMove}>
              Move
            </button>
            <button className="btn btn--secondary btn--sm" onClick={() => { setSelectedRows([]); setToggleCleared(t => !t); }}>
              Clear
            </button>
            <button className="btn btn--danger btn--sm" onClick={handleBulkDelete}>
              <FaTrash /> Delete
            </button>
          </div>
        </div>
      )}

      {/* ── Modals ── */}

      {showCreate && contactFormMode && (
        <div className="luxury-modal-overlay" onClick={closeContactForm}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">{contactFormMode === 'edit' ? 'Edit Contact' : 'Add New Contact'}</h3>
              <button type="button" className="luxury-modal-close" onClick={closeContactForm}><FiX /></button>
            </div>
            <form onSubmit={contactFormMode === 'edit' ? handleUpdate : handleCreate} className="luxury-modal-form">
              {contactFormError && <div className="import-error-msg">{contactFormError}</div>}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email *</label>
                <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="luxury-modal-input" required />
              </div>
              <div className="luxury-modal-row">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">First Name</label>
                  <input type="text" value={formData.first_name} onChange={e => setFormData({...formData, first_name: e.target.value})} className="luxury-modal-input" />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Last Name</label>
                  <input type="text" value={formData.last_name} onChange={e => setFormData({...formData, last_name: e.target.value})} className="luxury-modal-input" />
                </div>
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Phone</label>
                <input type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="luxury-modal-input" />
              </div>
              <div className="luxury-modal-row">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Company</label>
                  <input type="text" value={formData.company} onChange={e => setFormData({...formData, company: e.target.value})} className="luxury-modal-input" />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Business type</label>
                  <select value={formData.business_type} onChange={e => setFormData({...formData, business_type: e.target.value})} className="luxury-modal-input">
                    <option value="">Select…</option>
                    <option value="saas">SaaS / Software</option>
                    <option value="retail">Retail / E-commerce</option>
                    <option value="agency">Agency / Marketing</option>
                    <option value="healthcare">Healthcare</option>
                    <option value="finance">Finance</option>
                    <option value="education">Education</option>
                    <option value="nonprofit">Non-profit</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Tags</label>
                {tags.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>No tags in this workspace yet — create one below.</p>
                ) : (
                  <div className="luxury-tag-selector">
                    {tags.map(tag => (
                      <label key={tag.id} className="luxury-tag-option">
                        <input
                          type="checkbox"
                          checked={formData.tag_ids.includes(tag.id)}
                          onChange={e => {
                            const ids = e.target.checked ? [...formData.tag_ids, tag.id] : formData.tag_ids.filter(id => id !== tag.id);
                            setFormData({...formData, tag_ids: ids});
                          }}
                        />
                        <span className="luxury-tag-label" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                      </label>
                    ))}
                  </div>
                )}

                {/* Inline create-tag row */}
                <div style={{
                  marginTop: 12, paddingTop: 12,
                  borderTop: '1px solid var(--glass-border)',
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600, marginBottom: 8 }}>
                    Create new tag
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="color"
                      value={newTagColor}
                      onChange={e => setNewTagColor(e.target.value)}
                      title="Tag color"
                      style={{
                        width: 36, height: 36, padding: 0, border: '1px solid var(--glass-border)',
                        borderRadius: 8, background: 'transparent', cursor: 'pointer', flexShrink: 0,
                      }}
                    />
                    <input
                      type="text"
                      className="luxury-modal-input"
                      style={{ flex: 1, minWidth: 160 }}
                      placeholder="e.g. VIP, Newsletter"
                      value={newTagName}
                      onChange={e => { setNewTagName(e.target.value); setTagCreateError(''); }}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCreateTag(e); } }}
                      maxLength={255}
                      disabled={creatingTag}
                    />
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={handleCreateTag}
                      disabled={creatingTag || !newTagName.trim()}
                      style={{ flexShrink: 0 }}
                    >
                      {creatingTag ? 'Adding…' : '+ Add tag'}
                    </button>
                  </div>
                  {tagCreateError && (
                    <p style={{ marginTop: 8, fontSize: 12, color: '#dc2626' }}>{tagCreateError}</p>
                  )}
                </div>
              </div>

              {contactFormMode === 'edit' && (
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Status</label>
                  <label className="luxury-tag-option" style={{ display: 'inline-flex', marginTop: 4, opacity: editingReactivationBlocked ? 0.7 : 1 }}>
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      disabled={editingReactivationBlocked}
                      onChange={e => setFormData({ ...formData, is_active: e.target.checked })}
                    />
                    <span className="luxury-tag-label" style={{ backgroundColor: formData.is_active ? '#22c55e' : '#6b7280' }}>
                      {formData.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </label>
                  {editingReactivationBlocked && (
                    <p style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {reactivationBlockedLabel(editingReactivationBlockedReason)}
                    </p>
                  )}
                </div>
              )}

              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Notes</label>
                <textarea value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} className="luxury-modal-textarea" rows="3" />
              </div>
              <div className="luxury-modal-actions">
                <button type="button" onClick={closeContactForm} className="luxury-modal-cancel" disabled={savingContact}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={savingContact}>
                  {savingContact ? 'Saving…' : contactFormMode === 'edit' ? 'Save changes' : 'Add Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDivide && (
        <div className="luxury-modal-overlay" onClick={() => dividePhase !== 'processing' && resetDivide()}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Divider</h3>
              {dividePhase !== 'processing' && (
                <button className="luxury-modal-close" onClick={resetDivide}><FiX /></button>
              )}
            </div>

            {!dividePhase && (
              <div className="luxury-modal-form">
                <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Split all contacts in this workspace into equal segments and tag each segment automatically.
                </p>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Number of segments</label>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    className="luxury-modal-input"
                    value={divideSegments}
                    onChange={e => setDivideSegments(e.target.value)}
                  />
                  <p className="luxury-modal-help">Between 2 and 50 segments</p>
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Tag prefix</label>
                  <input
                    type="text"
                    className="luxury-modal-input"
                    placeholder="e.g. Split-July"
                    value={dividePrefix}
                    onChange={e => setDividePrefix(e.target.value)}
                    maxLength={100}
                  />
                  <p className="luxury-modal-help">Creates tags like &quot;{dividePrefix.trim() || 'Split-July'} 1&quot;, &quot;{dividePrefix.trim() || 'Split-July'} 2&quot;, …</p>
                </div>
                {dividePreview && (
                  <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--text-primary)' }}>
                    Will divide <strong>{dividePreview.total_contacts.toLocaleString()}</strong> contacts into{' '}
                    <strong>{dividePreview.segments}</strong> segments
                    {dividePreview.total_contacts > 0 && (
                      <> (~{dividePreview.min_per_segment}–{dividePreview.max_per_segment} per segment)</>
                    )}
                  </p>
                )}
                {divideError && (
                  <div className="import-error-msg" style={{ marginBottom: 12 }}>{divideError}</div>
                )}
                <div className="luxury-modal-actions">
                  <button type="button" onClick={resetDivide} className="luxury-modal-cancel">Cancel</button>
                  <button
                    type="button"
                    className="luxury-modal-submit"
                    disabled={!dividePrefix.trim() || !dividePreview || dividePreview.total_contacts === 0}
                    onClick={handleStartDivide}
                  >
                    Start divide
                  </button>
                </div>
              </div>
            )}

            {dividePhase === 'processing' && (
              <div className="luxury-modal-form">
                <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--text-primary)' }}>
                  Dividing contacts and applying tags…
                </p>
                <div style={{ height: 8, background: 'var(--bg-surface)', borderRadius: 4, overflow: 'hidden', marginBottom: 8 }}>
                  <div style={{
                    height: '100%',
                    width: `${divideStats.total > 0 ? Math.round((divideStats.processed / divideStats.total) * 100) : 0}%`,
                    background: 'var(--accent, #2563EB)',
                    transition: 'width 0.3s',
                  }} />
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {divideStats.processed.toLocaleString()} / {divideStats.total.toLocaleString()} contacts
                </p>
              </div>
            )}

            {dividePhase === 'completed' && divideSummary && (
              <div className="luxury-modal-form">
                <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--text-primary)' }}>
                  Divide complete. {(divideSummary.segment_counts || []).map((count, i) => (
                    <span key={i}>
                      {i > 0 && ', '}
                      <strong>{divideSummary.tag_prefix} {i + 1}</strong>: {count}
                    </span>
                  ))}
                </p>
                <div className="luxury-modal-actions">
                  <button type="button" onClick={resetDivide} className="luxury-modal-submit">Done</button>
                </div>
              </div>
            )}

            {dividePhase === 'failed' && (
              <div className="luxury-modal-form">
                <div className="import-error-msg" style={{ marginBottom: 12 }}>{divideError || 'Divide failed.'}</div>
                <div className="luxury-modal-actions">
                  <button type="button" onClick={() => { setDividePhase(null); setDivideError(null); }} className="luxury-modal-cancel">Back</button>
                  <button type="button" onClick={resetDivide} className="luxury-modal-submit">Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showImport && (
        <div className="luxury-modal-overlay" onClick={() => !['uploading','processing'].includes(importPhase) && setShowImport(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Import Contacts</h3>
              {!['uploading','processing'].includes(importPhase) && (
                <button className="luxury-modal-close" onClick={() => setShowImport(false)}><FiX /></button>
              )}
            </div>

            {/* ── Phase: file selection ── */}
            {!importPhase && (
              <div className="luxury-modal-form">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">File (CSV / Excel) *</label>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={e => handleFileSelect(e.target.files[0] || null)}
                    className="luxury-modal-input"
                    required
                  />
                  <p className="luxury-modal-help">
                    Max {MAX_IMPORT_ROWS.toLocaleString()} rows · .csv, .xlsx, .xls — columns auto-detected from header row
                  </p>
                </div>

                {importRowCount > 0 && !importError && (
                  <p style={{ margin: '-4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                    {importRowCount.toLocaleString()} rows detected
                  </p>
                )}

                {importError && (
                  <div>
                    <div className="import-error-msg">{importError}</div>
                    <div className="import-split-card">
                      <div className="import-split-card__text">
                        <strong>Split automatically</strong>
                        <span>
                          Import the first {MAX_IMPORT_ROWS.toLocaleString()} rows now and download the remaining{' '}
                          <strong>{(importRowCount - MAX_IMPORT_ROWS).toLocaleString()}</strong> rows as a separate file to import later.
                        </span>
                      </div>
                      <button type="button" className="import-split-btn" onClick={handleSplitFile}>
                        Split &amp; Download Rest →
                      </button>
                    </div>
                  </div>
                )}

                {importHeaders.length > 0 && !importError && (
                  <div className="luxury-modal-section">
                    <h4 className="luxury-modal-section-title">Detected Columns ({importHeaders.length})</h4>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {importHeaders.map((h, i) => {
                        const isKnown = knownFields.includes(h.toLowerCase());
                        return (
                          <span key={i} style={{
                            padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                            background: isKnown ? 'white' : 'var(--bg-surface)',
                            border: `1px solid ${isKnown ? 'rgba(61, 41, 173, 0.3)' : 'var(--glass-border)'}`,
                            color: isKnown ? '#002fff' : 'var(--text-muted)',
                          }}>
                            {h}
                          </span>
                        );
                      })}
                    </div>
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{
                        display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500,
                        background: 'white', border: '1px solid rgba(61, 41, 173, 0.3)', color: '#002fff',
                      }}>sample</span>
                      <span>recognized field</span>
                      <span style={{ opacity: 0.5 }}>·</span>
                      <span style={{
                        display: 'inline-block', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500,
                        background: 'var(--bg-surface)', border: '1px solid var(--glass-border)', color: 'var(--text-muted)',
                      }}>sample</span>
                      <span>saved as custom field</span>
                    </p>
                  </div>
                )}

                {importMissingTagsColumn && !importError && (
                  <div className="luxury-modal-field">
                    <label className="luxury-modal-label">Apply tags</label>
                    <p className="luxury-modal-help" style={{ marginTop: 0 }}>
                      This file has no Tags column. Choose tags to add to every imported contact.
                    </p>
                    {tags.length === 0 ? (
                      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>No tags in this workspace yet — create one below.</p>
                    ) : (
                      <div className="luxury-tag-selector">
                        {tags.map(tag => (
                          <label key={tag.id} className="luxury-tag-option">
                            <input
                              type="checkbox"
                              checked={importTagIds.includes(tag.id)}
                              onChange={e => {
                                setImportTagIds(prev => e.target.checked ? [...prev, tag.id] : prev.filter(id => id !== tag.id));
                              }}
                            />
                            <span className="luxury-tag-label" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    <div style={{
                      marginTop: 12, paddingTop: 12,
                      borderTop: '1px solid var(--glass-border)',
                    }}>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600, marginBottom: 8 }}>
                        Create new tag
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="color"
                          value={newTagColor}
                          onChange={e => setNewTagColor(e.target.value)}
                          title="Tag color"
                          style={{
                            width: 36, height: 36, padding: 0, border: '1px solid var(--glass-border)',
                            borderRadius: 8, background: 'transparent', cursor: 'pointer', flexShrink: 0,
                          }}
                        />
                        <input
                          type="text"
                          className="luxury-modal-input"
                          style={{ flex: 1, minWidth: 160 }}
                          placeholder="e.g. VIP, Newsletter"
                          value={newTagName}
                          onChange={e => { setNewTagName(e.target.value); setTagCreateError(''); }}
                          onKeyDown={e => { if (e.key === 'Enter') handleCreateTag(e); }}
                          maxLength={255}
                          disabled={creatingTag}
                        />
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={handleCreateTag}
                          disabled={creatingTag || !newTagName.trim()}
                          style={{ flexShrink: 0 }}
                        >
                          {creatingTag ? 'Creating…' : 'Add tag'}
                        </button>
                      </div>
                      {tagCreateError && (
                        <p style={{ marginTop: 8, fontSize: 12, color: '#dc2626' }}>{tagCreateError}</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="luxury-modal-actions">
                  <button type="button" onClick={resetImport} className="luxury-modal-cancel">Cancel</button>
                  <button type="button" className="luxury-modal-submit" disabled={!importFile || !!importError} onClick={handleImport}>
                    Start Import
                  </button>
                </div>
              </div>
            )}

            {/* ── Phase: uploading ── */}
            {importPhase === 'uploading' && (
              <div className="import-progress-body">
                <p className="import-progress-label">Uploading file…</p>
                <div className="import-progress-track">
                  <div className="import-progress-fill" style={{ width: `${uploadProgress}%` }} />
                </div>
                <div className="import-progress-pct">{uploadProgress}%</div>
              </div>
            )}

            {/* ── Phase: processing ── */}
            {importPhase === 'processing' && (() => {
              const pct = importStats.total > 0
                ? Math.round((importStats.processed / importStats.total) * 100)
                : null;
              return (
                <div className="import-progress-body">
                  <div className="import-progress-status">
                    <p className="import-progress-label">
                      {importStuck ? 'Import may be stuck' : 'Processing rows…'}
                    </p>
                    <div className="import-progress-pct">
                      {pct !== null ? `${pct}%` : '…'}
                    </div>
                    <div className="import-progress-track">
                      {pct !== null
                        ? <div className="import-progress-fill" style={{ width: `${pct}%` }} />
                        : <div className="import-progress-fill import-progress-fill--pulse" />
                      }
                    </div>
                    <div className="import-progress-meta">
                      <span>
                        {importStats.processed.toLocaleString()} / {importStats.total.toLocaleString()} rows
                      </span>
                      {importStats.successful > 0 || importStats.failed > 0 ? (
                        <span>
                          {importStats.successful.toLocaleString()} imported
                          {importStats.failed > 0 ? ` · ${importStats.failed.toLocaleString()} failed` : ''}
                        </span>
                      ) : (
                        <span>Working in the background</span>
                      )}
                    </div>
                    {importStuck && (
                      <div className="import-stuck-note" role="status">
                        No progress for a few minutes. The queue may be down — wait, cancel and retry, or contact support.
                      </div>
                    )}
                  </div>
                  <div className="luxury-modal-actions">
                    <button
                      type="button"
                      className="luxury-modal-delete"
                      onClick={cancelImport}
                      disabled={cancellingImport}
                    >
                      {cancellingImport ? 'Cancelling…' : 'Cancel import'}
                    </button>
                    <button
                      type="button"
                      className="luxury-modal-cancel"
                      onClick={() => setShowImport(false)}
                    >
                      Run in background
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* ── Phase: completed ── */}
            {importPhase === 'completed' && (
              <div className="import-progress-body">
                <div className="import-result-icon import-result-icon--success">✓</div>
                <p className="import-progress-label" style={{ textAlign: 'center' }}>Import Complete</p>
                <div className="import-stat-row">
                  <div className="import-stat">
                    <div className="import-stat__value" style={{ color: '#22c55e' }}>{importStats.successful.toLocaleString()}</div>
                    <div className="import-stat__label">Imported</div>
                  </div>
                  <div className="import-stat">
                    <div className="import-stat__value" style={{ color: importStats.failed > 0 ? '#f87171' : undefined }}>{importStats.failed.toLocaleString()}</div>
                    <div className="import-stat__label">Failed</div>
                  </div>
                  <div className="import-stat">
                    <div className="import-stat__value">{importStats.total.toLocaleString()}</div>
                    <div className="import-stat__label">Total Rows</div>
                  </div>
                </div>
                <div className="luxury-modal-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {importStats.failed > 0 && (
                    <button type="button" onClick={downloadFailedRows} className="luxury-modal-cancel" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      ↓ Failed Rows ({importStats.failed.toLocaleString()})
                    </button>
                  )}
                  {importStats.successful > 0 && importRowsRef.current.length > 0 && (
                    <button type="button" onClick={downloadSuccessfulRows} className="luxury-modal-cancel" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      ↓ Successful Rows ({importStats.successful.toLocaleString()})
                    </button>
                  )}
                  <button type="button" onClick={resetImport} className="luxury-modal-submit">Done</button>
                </div>
              </div>
            )}

            {/* ── Phase: failed ── */}
            {importPhase === 'failed' && (
              <div className="import-progress-body">
                <div className="import-result-icon import-result-icon--failed">✕</div>
                <p className="import-progress-label" style={{ textAlign: 'center', color: '#f87171' }}>Import Failed</p>
                {importError && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', margin: 0, lineHeight: 1.6 }}>{importError}</p>
                )}
                <div className="luxury-modal-actions">
                  <button type="button" onClick={() => {
                    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
                    setImportPhase(null); setImportError(null); setImportFile(null); setImportHeaders([]); setImportRowCount(0); setImportTagIds([]);
                  }} className="luxury-modal-cancel">
                    Try Again
                  </button>
                  <button type="button" onClick={resetImport} className="luxury-modal-submit">Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete Contact</h3>
              <button className="luxury-modal-close" onClick={cancelDelete}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">Are you sure? This action cannot be undone.</p>
            </div>
            <div className="luxury-modal-actions">
              <button type="button" onClick={cancelDelete} className="luxury-modal-cancel">Cancel</button>
              <button type="button" onClick={confirmDelete} className="luxury-modal-delete">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Tag Modal ── */}
      {showBulkTag && (
        <div className="luxury-modal-overlay" onClick={closeBulkTagModal}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Manage Tags — {selectedRows.length} Contacts</h3>
              <button className="luxury-modal-close" onClick={closeBulkTagModal}><FiX /></button>
            </div>
            <div className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Action</label>
                <div className="modal-radio-group">
                  {[{ value: 'add', label: 'Add tags to selected contacts' }, { value: 'remove', label: 'Remove tags from selected contacts' }].map(opt => (
                    <label
                      key={opt.value}
                      className={`modal-radio-option${bulkTagAction === opt.value ? ' modal-radio-option--active' : ''}`}
                      onClick={() => setBulkTagAction(opt.value)}
                    >
                      <input type="radio" name="bulk-tag-action" readOnly checked={bulkTagAction === opt.value} />
                      <div className={`modal-radio-circle${bulkTagAction === opt.value ? ' modal-radio-circle--active' : ''}`} />
                      <span style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="modal-divider" />
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Select Tags</label>
                {tags.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>No tags in this workspace yet — create one below.</p>
                ) : (
                  <div className="modal-checkbox-grid">
                    {tags.map(tag => (
                      <label key={tag.id} className="modal-checkbox-label">
                        <input
                          type="checkbox"
                          checked={bulkTagIds.includes(tag.id)}
                          onChange={e => {
                            setBulkTagIds(prev => e.target.checked ? [...prev, tag.id] : prev.filter(id => id !== tag.id));
                          }}
                        />
                        <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: tag.color, flexShrink: 0 }} />
                        {tag.name}
                      </label>
                    ))}
                  </div>
                )}

                {/* Inline create-tag row */}
                <div style={{
                  marginTop: 12, paddingTop: 12,
                  borderTop: '1px solid var(--glass-border)',
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600, marginBottom: 8 }}>
                    Create new tag
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="color"
                      value={newTagColor}
                      onChange={e => setNewTagColor(e.target.value)}
                      title="Tag color"
                      style={{
                        width: 36, height: 36, padding: 0, border: '1px solid var(--glass-border)',
                        borderRadius: 8, background: 'transparent', cursor: 'pointer', flexShrink: 0,
                      }}
                    />
                    <input
                      type="text"
                      className="luxury-modal-input"
                      style={{ flex: 1, minWidth: 160 }}
                      placeholder="e.g. VIP, Newsletter"
                      value={newTagName}
                      onChange={e => { setNewTagName(e.target.value); setTagCreateError(''); }}
                      onKeyDown={e => { if (e.key === 'Enter') handleCreateTag(e); }}
                      maxLength={255}
                      disabled={creatingTag}
                    />
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={handleCreateTag}
                      disabled={creatingTag || !newTagName.trim()}
                      style={{ flexShrink: 0 }}
                    >
                      {creatingTag ? 'Adding…' : '+ Add tag'}
                    </button>
                  </div>
                  {tagCreateError && (
                    <p style={{ marginTop: 8, fontSize: 12, color: '#dc2626' }}>{tagCreateError}</p>
                  )}
                </div>
              </div>
              <div className="luxury-modal-actions">
                <button type="button" onClick={closeBulkTagModal} className="luxury-modal-cancel">Cancel</button>
                <button type="button" onClick={handleBulkTag} className="luxury-modal-submit" disabled={!bulkTagIds.length}>
                  Apply to {selectedRows.length} Contacts
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Status Modal ── */}
      {showBulkStatus && (
        <div className="luxury-modal-overlay" onClick={() => setShowBulkStatus(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Change Status — {selectedRows.length} Contacts</h3>
              <button className="luxury-modal-close" onClick={() => setShowBulkStatus(false)}><FiX /></button>
            </div>
            <div className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Set Status To</label>
                <div className="modal-radio-group">
                  {[
                    { value: true,  label: 'Active',   desc: 'Contacts will receive campaign emails' },
                    { value: false, label: 'Inactive', desc: 'Contacts will be excluded from campaigns' },
                  ].map(opt => {
                    const disabled = opt.value === true && allSelectedBlocked;
                    return (
                    <label
                      key={String(opt.value)}
                      className={`modal-radio-option${bulkStatusValue === opt.value ? ' modal-radio-option--active' : ''}`}
                      onClick={() => { if (!disabled) setBulkStatusValue(opt.value); }}
                      style={{ opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
                    >
                      <input type="radio" name="bulk-status" readOnly checked={bulkStatusValue === opt.value} disabled={disabled} />
                      <div className={`modal-radio-circle${bulkStatusValue === opt.value ? ' modal-radio-circle--active' : ''}`} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', color: 'var(--text-primary)', fontWeight: 500 }}>{opt.label}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>{opt.desc}</div>
                      </div>
                    </label>
                    );
                  })}
                </div>
                {bulkStatusValue && selectedBlockedCount > 0 && (
                  <p style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    {selectedBlockedCount} selected contact{selectedBlockedCount !== 1 ? 's' : ''} cannot be reactivated
                    (hard bounce, complaint, or unsubscribe) and will be skipped.
                  </p>
                )}
              </div>
              <div className="luxury-modal-actions">
                <button type="button" onClick={() => setShowBulkStatus(false)} className="luxury-modal-cancel">Cancel</button>
                <button
                  type="button"
                  onClick={() => handleBulkStatus(bulkStatusValue)}
                  className="luxury-modal-submit"
                  disabled={bulkStatusValue && allSelectedBlocked}
                >
                  {bulkStatusValue && selectedBlockedCount > 0
                    ? `Activate ${selectedRows.length - selectedBlockedCount} contact${selectedRows.length - selectedBlockedCount !== 1 ? 's' : ''}`
                    : `Apply to ${selectedRows.length} Contacts`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Move Modal ── */}
      {showBulkMove && (
        <div className="luxury-modal-overlay" onClick={() => setShowBulkMove(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Move Contacts — {selectedRows.length} Selected</h3>
              <button className="luxury-modal-close" onClick={() => setShowBulkMove(false)}><FiX /></button>
            </div>
            <div className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Destination Workspace</label>
                {allWorkspaces.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No other workspaces available.</p>
                ) : (
                  <select
                    className="luxury-modal-input"
                    value={bulkMoveWorkspaceId}
                    onChange={e => setBulkMoveWorkspaceId(e.target.value)}
                  >
                    <option value="">Select a workspace…</option>
                    {allWorkspaces.map(w => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
                <p className="luxury-modal-help">Tags will be removed since they belong to the current workspace.</p>
              </div>
              <div className="luxury-modal-actions">
                <button type="button" onClick={() => setShowBulkMove(false)} className="luxury-modal-cancel">Cancel</button>
                <button type="button" onClick={handleBulkMove} className="luxury-modal-submit" disabled={!bulkMoveWorkspaceId}>
                  Move {selectedRows.length} Contacts
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Export Modal ── */}
      {showExportModal && (
        <div className="luxury-modal-overlay" onClick={() => setShowExportModal(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>

            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Export Contacts</h3>
              <button className="luxury-modal-close" onClick={() => setShowExportModal(false)}><FiX /></button>
            </div>

            <div className="luxury-modal-form">

              {/* Row scope */}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Rows to Export</label>
                <div className="modal-radio-group">
                  {[
                    ...(selectedRows.length > 0 ? [{ value: 'selected', label: 'Selected rows', count: selectedRows.length }] : []),
                    { value: 'page', label: 'Current page', count: contacts.length },
                    { value: 'all',  label: `All contacts${hasActiveFilters ? ' (filtered)' : ''}`, count: totalRows },
                  ].map(opt => (
                    <label
                      key={opt.value}
                      className={`modal-radio-option${exportScope === opt.value ? ' modal-radio-option--active' : ''}`}
                      onClick={() => setExportScope(opt.value)}
                    >
                      <input type="radio" name="export-scope" readOnly checked={exportScope === opt.value} />
                      <div className={`modal-radio-circle${exportScope === opt.value ? ' modal-radio-circle--active' : ''}`} />
                      <span style={{ flex: 1, fontSize: '0.9rem', color: 'var(--text-label)' }}>{opt.label}</span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>({opt.count.toLocaleString()})</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="modal-divider" />

              {/* Columns */}
              <div className="luxury-modal-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="luxury-modal-label">Columns</label>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <button type="button" style={{ fontSize: '0.75rem', color: 'red', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                      onClick={() => setExportColumns(EXPORT_COLS.map(c => c.key))}>Select All</button>
                    <button type="button" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
                      onClick={() => setExportColumns([])}>Clear</button>
                  </div>
                </div>
                <div className="modal-checkbox-grid">
                  {EXPORT_COLS.map(col => (
                    <label key={col.key} className="modal-checkbox-label">
                      <input
                        type="checkbox"
                        checked={exportColumns.includes(col.key)}
                        onChange={e => setExportColumns(prev =>
                          e.target.checked ? [...prev, col.key] : prev.filter(k => k !== col.key)
                        )}
                      />
                      {col.label}
                    </label>
                  ))}
                </div>
                {exportColumns.length === 0 && (
                  <p style={{ fontSize: '0.78rem', color: '#ef4444', margin: '4px 0 0' }}>Select at least one column.</p>
                )}
              </div>

              <div className="modal-divider" />

              {/* Format */}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">File Format</label>
                <div className="modal-format-group">
                  {[{ id: 'xlsx', icon: <FaFileExcel />, label: 'Excel (.xlsx)' }, { id: 'csv', icon: <FaFileCsv />, label: 'CSV (.csv)' }].map(f => (
                    <button key={f.id} type="button"
                      className={`modal-format-btn${exportFormat === f.id ? ' modal-format-btn--active' : ''}`}
                      onClick={() => setExportFormat(f.id)}>
                      {f.icon} {f.label}
                    </button>
                  ))}
                </div>
              </div>

            </div>

            <div className="luxury-modal-actions">
              <button type="button" className="luxury-modal-cancel" onClick={() => setShowExportModal(false)}>Cancel</button>
              <button type="button" className="luxury-modal-submit"
                disabled={exportLoading || exportColumns.length === 0}
                onClick={handleExport}>
                <FiDownload />
                {exportLoading
                  ? 'Exporting…'
                  : `Export ${exportScope === 'selected' ? selectedRows.length : exportScope === 'page' ? contacts.length : totalRows.toLocaleString()} Contacts`}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkDeleteConfirm && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete {selectedRows.length} Contacts</h3>
              <button className="luxury-modal-close" onClick={cancelBulkDelete}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">
                This will permanently delete {selectedRows.length} contact{selectedRows.length !== 1 ? 's' : ''}. This action cannot be undone.
              </p>
            </div>
            <div className="luxury-modal-actions">
              <button type="button" onClick={cancelBulkDelete} className="luxury-modal-cancel">Cancel</button>
              <button type="button" onClick={confirmBulkDelete} className="luxury-modal-delete">
                Delete {selectedRows.length} Contact{selectedRows.length !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default Contacts;
