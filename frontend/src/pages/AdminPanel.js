import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaBuilding, FaUserShield, FaArrowLeft, FaPen, FaKey, FaCreditCard, FaTrash, FaSync, FaTasks, FaExternalLinkAlt, FaRedo, FaChartBar, FaFlask, FaEnvelopeOpenText, FaUndo, FaEllipsisV, FaFileInvoiceDollar, FaAws, FaExchangeAlt, FaFileAlt, FaEnvelope, FaSearch, FaUsers, FaHeartbeat, FaSlidersH, FaBan } from 'react-icons/fa';
import Layout from '../components/Layout';
import AdminDeliverabilityPanel from '../components/AdminDeliverabilityPanel';
import AdminSuppressionsPanel from '../components/AdminSuppressionsPanel';
import AdminSimulatorContactsPanel from '../components/AdminSimulatorContactsPanel';
import AdminContactTransferPanel from '../components/AdminContactTransferPanel';
import AdminContactMessagesPanel from '../components/AdminContactMessagesPanel';
import AdminUserInvoicesModal from '../components/AdminUserInvoicesModal';
import AdminProposalPanel from '../components/AdminProposalPanel';
import AdminSeoPanel from '../components/AdminSeoPanel';
import AdminSalesPeoplePanel from '../components/AdminSalesPeoplePanel';
import AdminSalesCommissionsPanel from '../components/AdminSalesCommissionsPanel';
import AdminQueueTuningPanel from '../components/AdminQueueTuningPanel';
import { formatDate } from '../utils/dates';

const SECTION_TABS = {
  operations: ['workspaces', 'admins', 'contact-transfer', 'deliverability', 'suppressions', 'email-usage', 'resubscribes', 'simulator'],
  monitoring: ['queue', 'queue-tuning', 'horizon', 'pulse'],
  contacts: ['contact', 'proposal'],
  billing: ['plans', 'subscriptions', 'overage', 'aws-costs'],
  sales: ['people', 'commissions'],
  marketing: ['seo'],
};

const TAB_META = {
  workspaces: { label: 'Workspaces', icon: FaBuilding },
  admins: { label: 'Platform users', icon: FaUserShield },
  contact: { label: 'Contact', icon: FaEnvelope },
  'contact-transfer': { label: 'Contact transfer', icon: FaExchangeAlt },
  queue: { label: 'Queue', icon: FaTasks },
  'queue-tuning': { label: 'Queue tuning', icon: FaSlidersH },
  horizon: { label: 'Horizon', icon: FaExternalLinkAlt },
  pulse: { label: 'Pulse', icon: FaHeartbeat },
  deliverability: { label: 'Deliverability', icon: FaChartBar },
  suppressions: { label: 'Suppressions', icon: FaBan },
  'email-usage': { label: 'Email usage', icon: FaEnvelopeOpenText },
  resubscribes: { label: 'Resubscribes', icon: FaUndo },
  simulator: { label: 'Simulator', icon: FaFlask },
  proposal: { label: 'Proposal', icon: FaFileAlt },
  seo: { label: 'SEO', icon: FaSearch },
  plans: { label: 'Plans', icon: FaCreditCard },
  subscriptions: { label: 'Subscriptions', icon: FaFileInvoiceDollar },
  overage: { label: 'PAYG overage', icon: FaEnvelopeOpenText },
  'aws-costs': { label: 'AWS costs', icon: FaAws },
  people: { label: 'Sales people', icon: FaUsers },
  commissions: { label: 'Commissions', icon: FaFileInvoiceDollar },
};

const AdminPanel = () => {
  const { section: sectionParam, tab: tabParam } = useParams();
  const navigate = useNavigate();
  const section = sectionParam === 'billing'
    ? 'billing'
    : sectionParam === 'contacts'
      ? 'contacts'
      : sectionParam === 'marketing'
        ? 'marketing'
        : sectionParam === 'sales'
          ? 'sales'
          : sectionParam === 'monitoring'
            ? 'monitoring'
            : 'operations';
  const [tab, setTab] = useState(() => (
    tabParam && SECTION_TABS[section]?.includes(tabParam)
      ? tabParam
      : SECTION_TABS[section][0]
  ));
  const [workspaces, setWorkspaces] = useState([]);
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '' });
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [pwTarget, setPwTarget] = useState(null);
  const [pwForm, setPwForm] = useState({ password: '', password_confirmation: '' });
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [plans, setPlans] = useState([]);
  const [planForm, setPlanForm] = useState(null); // null | { mode: 'create'|'edit', data: {...} }
  const [planSaving, setPlanSaving] = useState(false);
  const [planError, setPlanError] = useState('');
  const [planSyncId, setPlanSyncId] = useState(null);
  const [queueStats, setQueueStats] = useState(null);
  const [queuePending, setQueuePending] = useState([]);
  const [queueRecent, setQueueRecent] = useState([]);
  const [queueFailed, setQueueFailed] = useState([]);
  const [queueRetryId, setQueueRetryId] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [deleteUserId, setDeleteUserId] = useState(null);
  const [emailUsage, setEmailUsage] = useState(null);
  const [resubscribes, setResubscribes] = useState([]);
  const [resubDeleteId, setResubDeleteId] = useState(null);
  const [contactMessages, setContactMessages] = useState([]);
  const [contactMarkId, setContactMarkId] = useState(null);
  const [contactDeleteId, setContactDeleteId] = useState(null);
  const [presenceWindow, setPresenceWindow] = useState(45);
  const [financeData, setFinanceData] = useState(null);
  const [invoiceUser, setInvoiceUser] = useState(null);
  const [overagePrices, setOveragePrices] = useState([]);
  const [overageReview, setOverageReview] = useState(null);
  const [overageSaving, setOverageSaving] = useState(false);
  const [overageForm, setOverageForm] = useState({ plan_id: '', unit_price_cents: '1', currency: 'usd' });
  const [awsCost, setAwsCost] = useState(null);
  const [awsCostError, setAwsCostError] = useState('');
  const [awsCostMonth, setAwsCostMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const fetchResubscribes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/resubscribes`, auth());
      setResubscribes(r.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load resubscribe activity');
      setResubscribes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteResubscribe = async (row) => {
    const label = row.email || `Contact #${row.contact_id ?? row.id}`;
    if (!window.confirm(`Delete the resubscribe record for "${label}"? This only removes the activity log entry.`)) return;
    setResubDeleteId(row.id);
    setError('');
    try {
      await axios.delete(`${API}/admin/resubscribes/${row.id}`, auth());
      setResubscribes(prev => prev.filter(r => r.id !== row.id));
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed');
    } finally {
      setResubDeleteId(null);
    }
  };

  const fetchContactMessages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/contact-messages`, auth());
      setContactMessages(r.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load contact messages');
      setContactMessages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const markContactMessageRead = async (row) => {
    if (row.is_read || row.read_at) return;
    setContactMarkId(row.id);
    try {
      const r = await axios.post(`${API}/admin/contact-messages/${row.id}/read`, {}, auth());
      setContactMessages(prev => prev.map(m => (m.id === row.id ? r.data : m)));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark message as read');
    } finally {
      setContactMarkId(null);
    }
  };

  const toggleContactMessageRead = async (row) => {
    setContactMarkId(row.id);
    try {
      const r = await axios.post(`${API}/admin/contact-messages/${row.id}/toggle-read`, {}, auth());
      setContactMessages(prev => prev.map(m => (m.id === row.id ? r.data : m)));
      return r.data;
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update read status');
      return null;
    } finally {
      setContactMarkId(null);
    }
  };

  const deleteContactMessage = async (row) => {
    const label = row.email || row.name || `Message #${row.id}`;
    if (!window.confirm(`Delete the contact message from "${label}"?`)) return;
    setContactDeleteId(row.id);
    setError('');
    try {
      await axios.delete(`${API}/admin/contact-messages/${row.id}`, auth());
      setContactMessages(prev => prev.filter(m => m.id !== row.id));
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed');
    } finally {
      setContactDeleteId(null);
    }
  };

  const fetchEmailUsage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/email-usage`, auth());
      setEmailUsage(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load email usage');
      setEmailUsage(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, pendingRes, recentRes, failedRes] = await Promise.all([
        axios.get(`${API}/admin/queue/stats`, auth()),
        axios.get(`${API}/admin/queue/jobs/pending`, auth()),
        axios.get(`${API}/admin/queue/jobs/recent`, auth()),
        axios.get(`${API}/admin/queue/jobs/failed`, auth()),
      ]);
      setQueueStats(statsRes.data);
      setQueuePending(pendingRes.data.jobs || []);
      setQueueRecent(recentRes.data.jobs || []);
      setQueueFailed(failedRes.data.jobs || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load queue monitor');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchFinance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/finance`, auth());
      setFinanceData(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load finance data');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAwsCost = useCallback(async (month) => {
    setLoading(true);
    setAwsCostError('');
    try {
      const r = await axios.get(`${API}/admin/aws-cost`, { ...auth(), params: { month } });
      setAwsCost(r.data);
    } catch (err) {
      setAwsCost(null);
      setAwsCostError(err.response?.data?.message || 'Failed to load AWS cost data');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchOverage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pricesRes, reviewRes] = await Promise.all([
        axios.get(`${API}/admin/overage-prices`, auth()),
        axios.get(`${API}/admin/overage-review`, auth()),
      ]);
      setOveragePrices(pricesRes.data.data || []);
      setOverageReview(reviewRes.data);
      if (plans.length === 0) {
        const pr = await axios.get(`${API}/admin/plans`, auth());
        setPlans(pr.data || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load overage data');
    } finally {
      setLoading(false);
    }
  }, [plans.length]);

  const saveOveragePrice = async (e) => {
    e.preventDefault();
    setOverageSaving(true);
    setError('');
    try {
      await axios.post(`${API}/admin/overage-prices`, {
        plan_id: overageForm.plan_id === '' ? null : Number(overageForm.plan_id),
        unit_price_cents: Number(overageForm.unit_price_cents),
        currency: overageForm.currency || 'usd',
        sync_stripe: true,
      }, auth());
      await fetchOverage();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save overage price');
    } finally {
      setOverageSaving(false);
    }
  };

  const syncOveragePrice = async (price) => {
    try {
      await axios.post(`${API}/admin/overage-prices/${price.id}/sync`, {}, auth());
      await fetchOverage();
    } catch (err) {
      setError(err.response?.data?.message || 'Stripe sync failed');
    }
  };

  useEffect(() => {
    const nextTab = tabParam && SECTION_TABS[section].includes(tabParam)
      ? tabParam
      : SECTION_TABS[section][0];
    setTab(nextTab);
  }, [section, tabParam]);

  useEffect(() => {
    if (sectionParam === 'contacts' && !tabParam) {
      navigate('/admin/contacts/contact', { replace: true });
    }
    if (sectionParam === 'marketing' && !tabParam) {
      navigate('/admin/marketing/seo', { replace: true });
    }
    if (sectionParam === 'sales' && !tabParam) {
      navigate('/admin/sales/people', { replace: true });
    }
    if (sectionParam === 'monitoring' && !tabParam) {
      navigate('/admin/monitoring/queue', { replace: true });
    }
  }, [sectionParam, tabParam, navigate]);

  const selectTab = (key) => {
    setTab(key);
    if (section === 'contacts') {
      navigate(`/admin/contacts/${key}`);
    }
    if (section === 'marketing') {
      navigate(`/admin/marketing/${key}`);
    }
    if (section === 'billing') {
      navigate(`/admin/billing/${key}`);
    }
    if (section === 'sales') {
      navigate(`/admin/sales/${key}`);
    }
    if (section === 'monitoring') {
      navigate(`/admin/monitoring/${key}`);
    }
  };

  useEffect(() => {
    if (tab === 'workspaces') fetchWorkspaces();
    if (tab === 'admins') fetchUsers();
    if (tab === 'plans') fetchPlans();
    if (tab === 'subscriptions') fetchFinance();
    if (tab === 'overage') fetchOverage();
    if (tab === 'aws-costs') {
      fetchAwsCost(awsCostMonth);
      fetchFinance();
    }
    if (tab === 'queue') fetchQueue();
    if (tab === 'email-usage') fetchEmailUsage();
    if (tab === 'resubscribes') fetchResubscribes();
    if (tab === 'contact') fetchContactMessages();
    if (tab === 'deliverability') {
      fetchUsers();
      fetchWorkspaces();
    }
    if (tab === 'simulator') {
      fetchUsers();
      fetchWorkspaces();
    }
    if (tab === 'contact-transfer') {
      fetchWorkspaces();
    }
  }, [tab, awsCostMonth, fetchQueue, fetchEmailUsage, fetchResubscribes, fetchContactMessages, fetchFinance, fetchAwsCost, fetchOverage]);

  useEffect(() => {
    if (tab !== 'queue') return undefined;
    const interval = setInterval(fetchQueue, 10000);
    return () => clearInterval(interval);
  }, [tab, fetchQueue]);

  const fetchPresence = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/admin/presence`, auth());
      const byId = new Map((r.data?.users || []).map(p => [p.id, p.last_active_at]));
      if (r.data?.window_seconds) setPresenceWindow(r.data.window_seconds);
      setUsers(prev => prev.map(u =>
        byId.has(u.id) ? { ...u, last_active_at: byId.get(u.id) } : u
      ));
    } catch {
      // presence is best-effort; ignore transient failures
    }
  }, []);

  useEffect(() => {
    if (tab !== 'admins') return undefined;
    fetchPresence();
    const interval = setInterval(fetchPresence, 15000);
    return () => clearInterval(interval);
  }, [tab, fetchPresence]);

  const fetchPlans = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/plans`, auth());
      setPlans(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  };

  const openCreatePlan = () => setPlanForm({
    mode: 'create',
    data: { name: '', slug: '', description: '', price_cents: 0, currency: 'usd', interval: 'month',
            contacts_limit: '', emails_per_month_limit: '', workspaces_limit: '', is_active: true, is_default: false, is_featured: false,
            sort_order: 0, features: '' }
  });
  const openEditPlan = (p) => setPlanForm({
    mode: 'edit',
    data: {
      ...p,
      contacts_limit: p.contacts_limit ?? '',
      emails_per_month_limit: p.emails_per_month_limit ?? '',
      workspaces_limit: p.workspaces_limit ?? '',
      features: (p.features || []).join('\n'),
    }
  });
  const closePlanForm = () => { setPlanForm(null); setPlanError(''); };

  const submitPlan = async (e) => {
    e.preventDefault();
    setPlanSaving(true);
    setPlanError('');
    const d = planForm.data;
    const payload = {
      name: d.name,
      slug: d.slug || undefined,
      description: d.description || null,
      price_cents: Number(d.price_cents) || 0,
      currency: d.currency || 'usd',
      interval: d.interval || 'month',
      contacts_limit: d.contacts_limit === '' ? null : Number(d.contacts_limit),
      emails_per_month_limit: d.emails_per_month_limit === '' ? null : Number(d.emails_per_month_limit),
      workspaces_limit: d.workspaces_limit === '' ? null : Number(d.workspaces_limit),
      is_active: !!d.is_active,
      is_default: !!d.is_default,
      is_featured: !!d.is_featured,
      sort_order: Number(d.sort_order) || 0,
      features: d.features ? d.features.split('\n').map(s => s.trim()).filter(Boolean) : [],
    };
    try {
      if (planForm.mode === 'create') {
        await axios.post(`${API}/admin/plans`, payload, auth());
      } else {
        await axios.put(`${API}/admin/plans/${d.id}`, payload, auth());
      }
      closePlanForm();
      fetchPlans();
    } catch (err) {
      setPlanError(err.response?.data?.message || 'Save failed');
    } finally {
      setPlanSaving(false);
    }
  };

  const deletePlan = async (p) => {
    if (!window.confirm(`Delete plan "${p.name}"?`)) return;
    try {
      await axios.delete(`${API}/admin/plans/${p.id}`, auth());
      fetchPlans();
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed');
    }
  };

  const syncPlan = async (p) => {
    setPlanSyncId(p.id);
    try {
      await axios.post(`${API}/admin/plans/${p.id}/sync`, {}, auth());
      fetchPlans();
    } catch (err) {
      setError(err.response?.data?.message || 'Sync failed');
    } finally {
      setPlanSyncId(null);
    }
  };

  const openHorizon = async () => {
    try {
      const r = await axios.post(`${API}/admin/queue/horizon-launch`, {}, auth());
      window.open(r.data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not open Horizon');
    }
  };

  const openPulse = async () => {
    try {
      const r = await axios.post(`${API}/admin/pulse-launch`, {}, auth());
      window.open(r.data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not open Pulse');
    }
  };

  const retryFailedJob = async (id) => {
    setQueueRetryId(id);
    try {
      await axios.post(`${API}/admin/queue/jobs/${id}/retry`, {}, auth());
      fetchQueue();
    } catch (err) {
      setError(err.response?.data?.message || 'Retry failed');
    } finally {
      setQueueRetryId(null);
    }
  };

  const formatJobTime = (ts) => (ts ? new Date(ts * 1000).toLocaleString() : '—');

  const queueWaitSeconds = () => {
    if (!queueStats?.wait) return '—';
    const values = Object.values(queueStats.wait);
    return values.length ? `${values[0]}s` : '—';
  };

  const statusBadgeClass = (status) => {
    if (status === 'running') return 'role-pill role-pill--owner';
    if (status === 'paused') return 'role-pill role-pill--member';
    return 'role-pill';
  };

  const isUserOnline = (u) => {
    if (!u.last_active_at) return false;
    const last = new Date(u.last_active_at).getTime();
    return Number.isFinite(last) && (Date.now() - last) <= presenceWindow * 1000;
  };

  const timeAgo = (value) => {
    if (!value) return 'never';
    const then = new Date(value).getTime();
    if (!Number.isFinite(then)) return 'never';
    const secs = Math.max(0, Math.round((Date.now() - then) / 1000));
    if (secs < 60) return 'just now';
    const mins = Math.round(secs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return `${days}d ago`;
  };

  const onlineCount = users.filter(isUserOnline).length;

  const fetchWorkspaces = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/workspaces`, auth());
      setWorkspaces(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load workspaces');
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, meRes] = await Promise.all([
        axios.get(`${API}/admin/users`, auth()),
        axios.get(`${API}/auth/me`, auth()),
      ]);
      setUsers(usersRes.data);
      setCurrentUserId(meRes.data?.id ?? null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  const deleteUser = async (user) => {
    const ownedNote = user.owned_workspaces_count > 0
      ? ` This will also delete ${user.owned_workspaces_count} workspace(s) they own.`
      : '';
    if (!window.confirm(`Delete user "${user.email}"?${ownedNote} This cannot be undone.`)) return;
    setDeleteUserId(user.id);
    setError('');
    try {
      await axios.delete(`${API}/admin/users/${user.id}`, auth());
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Delete failed');
    } finally {
      setDeleteUserId(null);
    }
  };

  const openDetail = async (workspace) => {
    setSelected(workspace);
    setDetail(null);
    try {
      const r = await axios.get(`${API}/admin/workspaces/${workspace.id}`, auth());
      setDetail(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load workspace');
    }
  };

  const promote = async (user) => {
    try {
      await axios.post(`${API}/admin/users/${user.id}/promote`, {}, auth());
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Promote failed');
    }
  };

  const demote = async (user) => {
    try {
      await axios.post(`${API}/admin/users/${user.id}/demote`, {}, auth());
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Demote failed');
    }
  };

  const openEdit = (user) => {
    setEditTarget(user);
    setEditForm({ name: user.name || '', email: user.email || '' });
    setEditError('');
  };

  const closeEdit = () => {
    setEditTarget(null);
    setEditError('');
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    setEditSaving(true);
    setEditError('');
    try {
      await axios.put(`${API}/admin/users/${editTarget.id}`, editForm, auth());
      closeEdit();
      fetchUsers();
    } catch (err) {
      setEditError(err.response?.data?.message || 'Update failed');
    } finally {
      setEditSaving(false);
    }
  };

  const openPassword = (user) => {
    setPwTarget(user);
    setPwForm({ password: '', password_confirmation: '' });
    setPwError('');
  };

  const closePassword = () => {
    setPwTarget(null);
    setPwError('');
  };

  const submitPassword = async (e) => {
    e.preventDefault();
    if (pwForm.password !== pwForm.password_confirmation) {
      setPwError('Passwords do not match');
      return;
    }
    setPwSaving(true);
    setPwError('');
    try {
      await axios.put(`${API}/admin/users/${pwTarget.id}/password`, pwForm, auth());
      closePassword();
    } catch (err) {
      setPwError(err.response?.data?.message || 'Password update failed');
    } finally {
      setPwSaving(false);
    }
  };

  if (selected) {
    return (
      <Layout title="Workspace details">
        <button className="btn btn--secondary btn--sm" onClick={() => { setSelected(null); setDetail(null); }}>
          <FaArrowLeft /> Back to workspaces
        </button>
        {!detail ? (
          <div className="data-surface" style={{ padding: 24, marginTop: 16 }}>Loading…</div>
        ) : (
          <>
            <div className="data-surface" style={{ padding: 24, marginTop: 16 }}>
              <h2 style={{ margin: '0 0 8px', fontFamily: "'Poppins', sans-serif" }}>{detail.workspace.name}</h2>
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Slug: <code>{detail.workspace.slug}</code> · Owner: {detail.workspace.owner?.email}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginTop: 20 }}>
                <Stat label="Members"  value={detail.workspace.workspace_users?.length ?? '—'} />
                <Stat label="Contacts" value={detail.workspace.contacts_count} />
                <Stat label="Campaigns" value={detail.workspace.campaigns_count} />
                <Stat label="Imports" value={detail.workspace.contact_imports_count} />
              </div>
            </div>
            <div className="data-surface" style={{ padding: 24, marginTop: 16 }}>
              <h3 style={{ margin: '0 0 16px', fontFamily: "'Poppins', sans-serif" }}>Members</h3>
              <table className="admin-table admin-table--stack">
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Role</th><th>Permissions</th></tr>
                </thead>
                <tbody>
                  {detail.members.map(m => (
                    <tr key={m.id}>
                      <td data-label="Name">{m.user?.name}</td>
                      <td data-label="Email">{m.user?.email}</td>
                      <td data-label="Role"><span className={`role-pill role-pill--${m.role}`}>{m.role}</span></td>
                      <td data-label="Permissions" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {m.permissions.length} {m.permissions_overridden ? '(custom)' : '(role default)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Layout>
    );
  }

  return (
    <Layout title="Admin panel">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          {SECTION_TABS[section].map(key => {
            const Icon = TAB_META[key].icon;
            return (
              <button
                key={key}
                className={`btn btn--sm ${tab === key ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => selectTab(key)}
              >
                <Icon /> {TAB_META[key].label}
              </button>
            );
          })}
        </div>
        {tab === 'plans' && (
          <button className="btn btn--primary btn--sm" onClick={openCreatePlan}>+ New plan</button>
        )}
        {tab === 'queue' && (
          <button className="btn btn--secondary btn--sm" onClick={fetchQueue} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
        {tab === 'email-usage' && (
          <button className="btn btn--secondary btn--sm" onClick={fetchEmailUsage} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
        {tab === 'resubscribes' && (
          <button className="btn btn--secondary btn--sm" onClick={fetchResubscribes} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
        {tab === 'contact' && (
          <button className="btn btn--secondary btn--sm" onClick={fetchContactMessages} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
        {tab === 'subscriptions' && (
          <button className="btn btn--secondary btn--sm" onClick={fetchFinance} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
        {tab === 'aws-costs' && (
          <button className="btn btn--secondary btn--sm" onClick={() => fetchAwsCost(awsCostMonth)} disabled={loading}>
            <FaSync /> Refresh
          </button>
        )}
      </div>

      {error && <div className="data-surface" style={{ padding: 16, marginBottom: 12, color: 'var(--danger)' }}>{error}</div>}

      {tab === 'workspaces' && (
        <div className="data-surface" style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24 }}>Loading…</div>
          ) : workspaces.length === 0 ? (
            <div className="empty-state">
              <FaBuilding className="empty-state__icon" />
              <h3 className="empty-state__title">No workspaces</h3>
            </div>
          ) : (
            <table className="admin-table admin-table--stack">
              <thead>
                <tr>
                  <th>Workspace</th>
                  <th>Owner</th>
                  <th>Plan</th>
                  <th style={{ textAlign: 'right' }}>Members</th>
                  <th style={{ textAlign: 'right' }}>Contacts</th>
                  <th style={{ textAlign: 'right' }}>Campaigns</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {workspaces.map(w => (
                  <tr key={w.id}>
                    <td data-label="Workspace">
                      <div style={{ fontWeight: 600 }}>{w.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{w.slug}</div>
                    </td>
                    <td data-label="Owner">{w.owner?.email}</td>
                    <td data-label="Plan">{w.subscription_plan || 'free'}</td>
                    <td data-label="Members" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{w.members_count}</td>
                    <td data-label="Contacts" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{w.contacts_count}</td>
                    <td data-label="Campaigns" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{w.campaigns_count}</td>
                    <td data-label="Actions"><button className="btn btn--secondary btn--sm" onClick={() => openDetail(w)}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {editTarget && (
        <div className="luxury-modal-overlay" onClick={closeEdit}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Edit user</h3>
            </div>
            <form onSubmit={submitEdit} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Name</label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  className="luxury-modal-input"
                  required
                  disabled={editSaving}
                  autoFocus
                />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={e => setEditForm(f => ({ ...f, email: e.target.value }))}
                  className="luxury-modal-input"
                  required
                  disabled={editSaving}
                />
              </div>
              {editError && <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{editError}</p>}
              <div className="luxury-modal-actions">
                <button type="button" onClick={closeEdit} className="luxury-modal-cancel" disabled={editSaving}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={editSaving}>
                  {editSaving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pwTarget && (
        <div className="luxury-modal-overlay" onClick={closePassword}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Reset password</h3>
            </div>
            <form onSubmit={submitPassword} className="luxury-modal-form">
              <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Set a new password for <strong>{pwTarget.email}</strong>. The user will need to use this password on their next login.
              </p>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">New password</label>
                <input
                  type="password"
                  value={pwForm.password}
                  onChange={e => setPwForm(f => ({ ...f, password: e.target.value }))}
                  className="luxury-modal-input"
                  minLength={8}
                  required
                  disabled={pwSaving}
                  autoFocus
                />
                <p className="luxury-modal-help">At least 8 characters.</p>
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Confirm password</label>
                <input
                  type="password"
                  value={pwForm.password_confirmation}
                  onChange={e => setPwForm(f => ({ ...f, password_confirmation: e.target.value }))}
                  className="luxury-modal-input"
                  minLength={8}
                  required
                  disabled={pwSaving}
                />
              </div>
              {pwError && <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{pwError}</p>}
              <div className="luxury-modal-actions">
                <button type="button" onClick={closePassword} className="luxury-modal-cancel" disabled={pwSaving}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={pwSaving}>
                  {pwSaving ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === 'plans' && (
        <div className="data-surface" style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24 }}>Loading…</div>
          ) : plans.length === 0 ? (
            <div className="empty-state">
              <FaCreditCard className="empty-state__icon" />
              <h3 className="empty-state__title">No plans yet</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Create your first plan and sync it to Stripe.</p>
            </div>
          ) : (
            <table className="admin-table admin-table--stack">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Price</th>
                  <th>Limits</th>
                  <th>Stripe</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {plans.map(p => (
                  <tr key={p.id}>
                    <td data-label="Plan">
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.slug}</div>
                    </td>
                    <td data-label="Price">
                      {currencySymbol(p.currency)}{(p.price_cents / 100).toFixed(2)} {p.currency?.toUpperCase()} / {p.interval}
                    </td>
                    <td data-label="Limits" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {p.contacts_limit ? `${p.contacts_limit.toLocaleString()} contacts` : '∞ contacts'}<br/>
                      {p.emails_per_month_limit ? `${p.emails_per_month_limit.toLocaleString()} emails/mo` : '∞ emails/mo'}
                    </td>
                    <td data-label="Stripe" style={{ fontSize: 12 }}>
                      {p.stripe_price_id ? (
                        <span style={{ color: '#059669' }}>Synced</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Not synced</span>
                      )}
                      {p.stripe_product_id && <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{p.stripe_product_id}</div>}
                    </td>
                    <td data-label="Status">
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`role-pill role-pill--${p.is_active ? 'owner' : 'member'}`}>
                          {p.is_active ? 'active' : 'inactive'}
                        </span>
                        {p.is_default && (
                          <span style={{ background: 'rgba(37,99,235,0.15)', color: '#2563EB', padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                            Default
                          </span>
                        )}
                        {p.is_featured && (
                          <span style={{ background: 'rgba(245,158,11,0.15)', color: '#d97706', padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                            Popular
                          </span>
                        )}
                      </div>
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                        <button className="btn btn--secondary btn--sm" onClick={() => syncPlan(p)} disabled={planSyncId === p.id}>
                          <FaSync /> {planSyncId === p.id ? 'Syncing…' : (p.stripe_price_id ? 'Re-sync' : 'Sync to Stripe')}
                        </button>
                        <button className="btn btn--secondary btn--sm" onClick={() => openEditPlan(p)}>
                          <FaPen /> Edit
                        </button>
                        <button className="btn btn--danger btn--sm" onClick={() => deletePlan(p)}>
                          <FaTrash />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {planForm && (
        <div className="luxury-modal-overlay" onClick={closePlanForm}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">{planForm.mode === 'create' ? 'Create plan' : 'Edit plan'}</h3>
            </div>
            <form onSubmit={submitPlan} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Name</label>
                <input className="luxury-modal-input" value={planForm.data.name}
                  onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, name: e.target.value } }))} required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Slug (optional)</label>
                <input className="luxury-modal-input" value={planForm.data.slug || ''}
                  onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, slug: e.target.value } }))} />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Description</label>
                <textarea className="luxury-modal-input" rows={2} value={planForm.data.description || ''}
                  onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, description: e.target.value } }))} />
              </div>
              <div className="admin-form-grid admin-form-grid--3">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Price (cents)</label>
                  <input type="number" className="luxury-modal-input" value={planForm.data.price_cents}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, price_cents: e.target.value } }))} required />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Currency</label>
                  <select className="luxury-modal-input" value={planForm.data.currency}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, currency: e.target.value } }))}>
                    <option value="usd">USD ($)</option>
                    <option value="gbp">GBP (£)</option>
                    <option value="eur">EUR (€)</option>
                  </select>
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Interval</label>
                  <select className="luxury-modal-input" value={planForm.data.interval}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, interval: e.target.value } }))}>
                    <option value="month">Month</option>
                    <option value="year">Year</option>
                  </select>
                </div>
              </div>
              <div className="admin-form-grid admin-form-grid--3">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Contacts limit</label>
                  <input type="number" className="luxury-modal-input" value={planForm.data.contacts_limit}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, contacts_limit: e.target.value } }))} placeholder="∞" />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Emails / month</label>
                  <input type="number" className="luxury-modal-input" value={planForm.data.emails_per_month_limit}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, emails_per_month_limit: e.target.value } }))} placeholder="∞" />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Workspaces</label>
                  <input type="number" className="luxury-modal-input" value={planForm.data.workspaces_limit}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, workspaces_limit: e.target.value } }))} placeholder="∞" />
                </div>
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Features (one per line)</label>
                <textarea className="luxury-modal-input" rows={3} value={planForm.data.features}
                  onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, features: e.target.value } }))} />
              </div>
              <div className="admin-form-grid admin-form-grid--4">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Sort order</label>
                  <input type="number" className="luxury-modal-input" value={planForm.data.sort_order}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, sort_order: e.target.value } }))} />
                </div>
                <div className="luxury-modal-field" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                  <input type="checkbox" id="plan-active" checked={!!planForm.data.is_active}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, is_active: e.target.checked } }))} />
                  <label htmlFor="plan-active" style={{ fontSize: 14 }}>Active</label>
                </div>
                <div className="luxury-modal-field" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                  <input type="checkbox" id="plan-default" checked={!!planForm.data.is_default}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, is_default: e.target.checked } }))} />
                  <label htmlFor="plan-default" style={{ fontSize: 14 }}>Default (entry plan)</label>
                </div>
                <div className="luxury-modal-field" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                  <input type="checkbox" id="plan-featured" checked={!!planForm.data.is_featured}
                    onChange={e => setPlanForm(f => ({ ...f, data: { ...f.data, is_featured: e.target.checked } }))} />
                  <label htmlFor="plan-featured" style={{ fontSize: 14 }}>Featured (Most popular)</label>
                </div>
              </div>
              {planForm.data.is_default && (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                  New customers will be required to subscribe to this plan first. Only one plan can be marked default at a time — saving this will clear the flag on any other plan.
                </p>
              )}
              {planForm.data.is_featured && (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                  Shows a “Most popular” badge and highlighted border on the homepage and billing page. Only one plan can be featured at a time — saving this will clear the flag on any other plan.
                </p>
              )}
              {planError && <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{planError}</p>}
              <div className="luxury-modal-actions">
                <button type="button" onClick={closePlanForm} className="luxury-modal-cancel" disabled={planSaving}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={planSaving}>
                  {planSaving ? 'Saving…' : (planForm.mode === 'create' ? 'Create plan' : 'Save changes')}
                </button>
              </div>
              {planForm.mode === 'edit' && planForm.data.stripe_price_id && (
                <p className="luxury-modal-help" style={{ fontSize: 12 }}>
                  Changing price/currency/interval will require a Stripe re-sync to create a new price.
                </p>
              )}
            </form>
          </div>
        </div>
      )}

      {tab === 'admins' && (
        <div className="data-surface">
          <div className="presence-summary">
            <span className="presence-dot presence-dot--online" />
            <strong>{onlineCount}</strong>
            <span className="presence-summary__label">
              {onlineCount === 1 ? 'user online now' : 'users online now'}
            </span>
          </div>
          {loading ? (
            <div style={{ padding: 24 }}>Loading…</div>
          ) : (
            <table className="admin-table admin-table--users admin-table--stack">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Status</th><th>Activity</th><th>Joined</th><th aria-label="Actions"></th></tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td data-label="Name">{u.name}</td>
                    <td data-label="Email"><span className="cell-truncate" title={u.email}>{u.email}</span></td>
                    <td data-label="Status">{u.is_super_admin
                      ? <span className="role-pill role-pill--owner">super admin</span>
                      : <span className="role-pill role-pill--member">user</span>}</td>
                    <td data-label="Activity">
                      {isUserOnline(u) ? (
                        <span className="presence-badge presence-badge--online">
                          <span className="presence-dot presence-dot--online" /> Online
                        </span>
                      ) : (
                        <span className="presence-badge presence-badge--offline" title={u.last_active_at ? new Date(u.last_active_at).toLocaleString() : 'No activity recorded'}>
                          <span className="presence-dot presence-dot--offline" /> Offline
                          <span className="presence-badge__seen">· {timeAgo(u.last_active_at)}</span>
                        </span>
                      )}
                    </td>
                    <td data-label="Joined" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                      {u.created_at ? formatDate(u.created_at) : '—'}
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                        <RowActionsMenu>
                          <button className="row-menu__item" onClick={() => openEdit(u)}>
                            <FaPen /> Edit
                          </button>
                          <button className="row-menu__item" onClick={() => openPassword(u)}>
                            <FaKey /> Password
                          </button>
                          <button className="row-menu__item" onClick={() => setInvoiceUser({ id: u.id, name: u.name, email: u.email })}>
                            <FaFileInvoiceDollar /> Invoices
                          </button>
                          {u.is_super_admin
                            ? <button className="row-menu__item row-menu__item--danger" onClick={() => demote(u)}><FaUserShield /> Demote</button>
                            : <button className="row-menu__item" onClick={() => promote(u)}><FaUserShield /> Make admin</button>}
                          {String(u.id) !== String(currentUserId) && (
                            <button
                              className="row-menu__item row-menu__item--danger"
                              onClick={() => deleteUser(u)}
                              disabled={deleteUserId === u.id}
                            >
                              <FaTrash /> {deleteUserId === u.id ? 'Deleting…' : 'Delete'}
                            </button>
                          )}
                        </RowActionsMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'queue' && (
        <>
          {queueStats?.status === 'inactive' && (
            <div className="data-surface" style={{ padding: 16, marginBottom: 12, color: 'var(--danger)' }}>
              Horizon is inactive. Start workers with <code>php artisan horizon</code>.
            </div>
          )}

          {loading && !queueStats ? (
            <div className="data-surface" style={{ padding: 24 }}>Loading…</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 16 }}>
                <Stat label="Status" value={
                  <span className={statusBadgeClass(queueStats?.status)}>{queueStats?.status || '—'}</span>
                } />
                <Stat label="Jobs / min" value={queueStats?.jobsPerMinute ?? '—'} />
                <Stat label="Workers" value={queueStats?.processes ?? '—'} />
                <Stat label="Failed (recent)" value={queueStats?.failedJobs ?? '—'} />
                <Stat label="Queue wait" value={queueWaitSeconds()} />
                <Stat label="Recent jobs" value={queueStats?.recentJobs ?? '—'} />
              </div>

              <QueueJobTable
                title="Pending jobs"
                jobs={queuePending}
                emptyMessage="No pending jobs"
                formatJobTime={formatJobTime}
              />

              <QueueJobTable
                title="Recent jobs"
                jobs={queueRecent}
                emptyMessage="No recent jobs"
                formatJobTime={formatJobTime}
              />

              <QueueJobTable
                title="Failed jobs"
                jobs={queueFailed}
                emptyMessage="No failed jobs"
                formatJobTime={formatJobTime}
                showException
                onRetry={retryFailedJob}
                retryingId={queueRetryId}
              />
            </>
          )}
        </>
      )}

      {tab === 'horizon' && (
        <div className="data-surface" style={{ padding: 24 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>Horizon</h3>
          <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 14, maxWidth: 560 }}>
            Full queue dashboard — supervisors, metrics, and failed jobs. Opens on the API host with a one-time super-admin session.
          </p>
          <button type="button" className="btn btn--primary" onClick={openHorizon}>
            <FaExternalLinkAlt /> Open Horizon
          </button>
        </div>
      )}

      {tab === 'pulse' && (
        <div className="data-surface" style={{ padding: 24 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>Pulse</h3>
          <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 14, maxWidth: 560 }}>
            Application performance — slow requests, jobs, queries, and exceptions. Opens on the API host with a one-time super-admin session.
          </p>
          <button type="button" className="btn btn--primary" onClick={openPulse}>
            <FaExternalLinkAlt /> Open Pulse
          </button>
        </div>
      )}

      {tab === 'deliverability' && (
        <AdminDeliverabilityPanel users={users} workspaces={workspaces} auth={auth} />
      )}

      {tab === 'suppressions' && (
        <AdminSuppressionsPanel auth={auth} />
      )}

      {tab === 'email-usage' && (
        <EmailUsagePanel usage={emailUsage} loading={loading} />
      )}

      {tab === 'resubscribes' && (
        <ResubscribesPanel rows={resubscribes} loading={loading} onDelete={deleteResubscribe} deletingId={resubDeleteId} />
      )}

      {tab === 'contact' && (
        <AdminContactMessagesPanel
          rows={contactMessages}
          loading={loading}
          onMarkRead={markContactMessageRead}
          onToggleRead={toggleContactMessageRead}
          onDelete={deleteContactMessage}
          togglingId={contactMarkId}
          deletingId={contactDeleteId}
        />
      )}

      {tab === 'queue-tuning' && (
        <AdminQueueTuningPanel />
      )}

      {tab === 'simulator' && (
        <AdminSimulatorContactsPanel users={users} workspaces={workspaces} auth={auth} />
      )}

      {tab === 'contact-transfer' && (
        <AdminContactTransferPanel workspaces={workspaces} auth={auth} />
      )}

      {tab === 'proposal' && (
        <AdminProposalPanel />
      )}

      {tab === 'seo' && (
        <AdminSeoPanel />
      )}

      {tab === 'subscriptions' && (
        <SubscriptionsPanel data={financeData} loading={loading} onOpenInvoices={setInvoiceUser} />
      )}
      {tab === 'overage' && (
        <OveragePanel
          prices={overagePrices}
          review={overageReview}
          plans={plans}
          loading={loading}
          form={overageForm}
          setForm={setOverageForm}
          saving={overageSaving}
          onSave={saveOveragePrice}
          onSync={syncOveragePrice}
        />
      )}
      {tab === 'aws-costs' && (
        <AwsCostPanel
          cost={awsCost}
          loading={loading}
          error={awsCostError}
          month={awsCostMonth}
          onMonthChange={setAwsCostMonth}
          overageRevenue={financeData?.overage_revenue}
        />
      )}

      {tab === 'people' && section === 'sales' && (
        <AdminSalesPeoplePanel />
      )}

      {tab === 'commissions' && section === 'sales' && (
        <AdminSalesCommissionsPanel />
      )}

      {invoiceUser && (
        <AdminUserInvoicesModal
          user={invoiceUser}
          auth={auth}
          onClose={() => setInvoiceUser(null)}
        />
      )}
    </Layout>
  );
};

const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const formatCount = (n) => (typeof n === 'number' ? Math.round(n).toLocaleString() : '—');

const CURRENCY_ORDER = ['usd', 'eur', 'gbp'];

const formatMoneyMap = (map) => {
  if (!map || Object.keys(map).length === 0) return '—';
  return Object.entries(map)
    .map(([currency, cents]) => `${currencySymbol(currency)}${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
    .join(' · ');
};

/** Prefer USD → EUR → GBP, then any other currencies Stripe returns. */
const orderedCurrencies = (available = {}, pending = {}) => {
  const keys = new Set([...Object.keys(available), ...Object.keys(pending)]);
  const preferred = CURRENCY_ORDER.filter((c) => keys.has(c));
  const rest = [...keys].filter((c) => !CURRENCY_ORDER.includes(c)).sort();
  return [...preferred, ...rest];
};

const formatCents = (cents, currency) => {
  if (cents == null) return '—';
  return `${currencySymbol(currency)}${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const EmailUsagePanel = ({ usage, loading }) => {
  if (loading && !usage) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading…</div>;
  }
  if (!usage) {
    return (
      <div className="empty-state">
        <FaEnvelopeOpenText className="empty-state__icon" />
        <h3 className="empty-state__title">No email usage data</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Could not retrieve the SES sending quota.</p>
      </div>
    );
  }

  const unlimited = usage.unlimited;
  const dailyLimit = unlimited ? '∞' : formatCount(usage.daily_limit);
  const remaining = unlimited ? '∞' : formatCount(usage.remaining);
  const sent = formatCount(usage.sent);
  const pct = (!unlimited && usage.daily_limit > 0)
    ? Math.min(100, (usage.sent / usage.daily_limit) * 100)
    : 0;
  const barColor = pct >= 90 ? 'var(--danger, #dc2626)' : pct >= 70 ? '#d97706' : '#059669';

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
        <Stat label="Daily email usage" value={dailyLimit} />
        <Stat label="Emails sent" value={sent} />
        <Stat label="Remaining sends" value={remaining} />
      </div>
      <div className="data-surface" style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
          <span style={{ fontWeight: 600 }}>Last 24 hours</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
            {sent}{!unlimited && ` / ${dailyLimit}`} {!unlimited && `(${pct.toFixed(1)}%)`}
          </span>
        </div>
        {unlimited ? (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
            This SES account has no daily sending limit.
          </p>
        ) : (
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--glass-border)', borderRadius: 999, height: 12, overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: barColor, transition: 'width 0.3s ease' }} />
          </div>
        )}
        <div style={{ marginTop: 16, fontSize: 12, color: 'var(--text-muted)' }}>
          Max send rate: {usage.max_send_rate ? `${usage.max_send_rate}/sec` : '—'} · Region: {usage.region || '—'}
        </div>
      </div>
    </>
  );
};

const buildMonthOptions = (count = 12) => {
  const out = [];
  const now = new Date();
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = formatDate(d, { month: 'long', year: 'numeric' });
    out.push({ value, label });
  }
  return out;
};

const AwsCostPanel = ({ cost, loading, error, month, onMonthChange, overageRevenue }) => {
  const monthOptions = buildMonthOptions(12);
  const amount = cost
    ? `${(cost.unit || 'USD')} ${Number(cost.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—';
  const selectedLabel = monthOptions.find(o => o.value === month)?.label || month;
  const overageLabel = formatMoneyMap(overageRevenue);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <label htmlFor="aws-cost-month" style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>
          Billing month
        </label>
        <select
          id="aws-cost-month"
          className="input"
          value={month}
          onChange={(e) => onMonthChange(e.target.value)}
          style={{ maxWidth: 220 }}
        >
          {monthOptions.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="data-surface" style={{ padding: 16, marginBottom: 12, color: 'var(--danger)' }}>
          {error}
        </div>
      ) : loading && !cost ? (
        <div className="data-surface" style={{ padding: 24 }}>Loading…</div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
            <Stat label={`AWS spend (${selectedLabel})`} value={amount} />
            <Stat label="PAYG overage revenue (invoiced)" value={overageLabel} />
          </div>
          <div className="data-surface" style={{ padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <FaAws style={{ fontSize: 20, color: '#ff9900' }} />
              <span style={{ fontWeight: 600 }}>SES / AWS cost vs overage margin</span>
              {cost?.estimated && (
                <span style={{
                  fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em',
                  color: '#d97706', background: 'rgba(217,119,6,0.12)', border: '1px solid rgba(217,119,6,0.3)',
                  borderRadius: 999, padding: '2px 8px',
                }}>
                  Estimated
                </span>
              )}
            </div>
            <p style={{ marginTop: 0, marginBottom: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              Compare AWS/SES spend for the selected month with cumulative invoiced email overage revenue.
              Overage is billed in the customer&apos;s plan currency and is not filtered to this calendar month.
            </p>
          </div>
        </>
      )}
    </>
  );
};

const Stat = ({ label, value }) => (
  <div style={{
    background: 'var(--bg-surface)', border: '1px solid var(--glass-border)',
    borderRadius: 12, padding: 14,
  }}>
    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, fontVariantNumeric: 'tabular-nums', fontFamily: "'Poppins', sans-serif" }}>{value ?? '—'}</div>
  </div>
);

const planAmount = (plan) => {
  if (!plan) return '—';
  const per = plan.interval === 'year' ? '/yr' : '/mo';
  return `${currencySymbol(plan.currency)}${(plan.price_cents / 100).toFixed(2)} ${(plan.currency || 'usd').toUpperCase()}${per}`;
};

const SubscriptionsPanel = ({ data, loading, onOpenInvoices }) => {
  if (loading && !data) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading…</div>;
  }
  if (!data) {
    return (
      <div className="empty-state">
        <FaFileInvoiceDollar className="empty-state__icon" />
        <h3 className="empty-state__title">No finance data</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Could not load subscription and revenue data.</p>
      </div>
    );
  }

  const subs = data.subscriptions || [];
  const revenueValue = data.revenue_to_date
    ? formatMoneyMap(data.revenue_to_date)
    : (data.revenue_error || 'Unavailable');
  const isLive = data.stripe_mode === 'live';

  return (
    <>
      {data.stripe_mode && (
        <div style={{ marginBottom: 12 }}>
          <span
            title={isLive
              ? 'Connected to live Stripe keys. These are real payments.'
              : 'Connected to test/sandbox Stripe keys. These are test payments, not real money.'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 0.3,
              textTransform: 'uppercase',
              color: isLive ? '#047857' : '#b45309',
              background: isLive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
              border: `1px solid ${isLive ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: isLive ? '#10b981' : '#f59e0b' }} />
            {isLive ? 'Stripe: Live mode' : 'Stripe: Test mode'}
          </span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
        <Stat label="Active subscriptions" value={formatCount(data.active_subscriptions)} />
        <Stat label="Revenue to date" value={revenueValue} />
        <Stat label="Expected next month" value={formatMoneyMap(data.expected_next_month)} />
        <Stat label="Overage revenue" value={formatMoneyMap(data.overage_revenue)} />
      </div>

      {(data.stripe_balances || data.stripe_balances_error) && (
        <div className="data-surface" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 600 }}>Stripe balances</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Available for payout · Pending clears into available
            </div>
          </div>
          {data.stripe_balances_error ? (
            <div style={{ color: 'var(--danger)', fontSize: 13 }}>{data.stripe_balances_error}</div>
          ) : (() => {
            const currencies = orderedCurrencies(
              data.stripe_balances?.available,
              data.stripe_balances?.pending,
            );
            if (currencies.length === 0) {
              return (
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  No currency balances on this Stripe account yet.
                </div>
              );
            }
            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                {currencies.map((currency) => {
                  const available = data.stripe_balances?.available?.[currency] ?? 0;
                  const pending = data.stripe_balances?.pending?.[currency] ?? 0;
                  return (
                    <div
                      key={currency}
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--glass-border)',
                        borderRadius: 12,
                        padding: 14,
                      }}
                    >
                      <div style={{
                        fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase',
                        letterSpacing: '0.06em', fontWeight: 600,
                      }}>
                        {currency}
                      </div>
                      <div style={{
                        fontSize: 22, fontWeight: 700, marginTop: 4,
                        fontVariantNumeric: 'tabular-nums', fontFamily: "'Poppins', sans-serif",
                      }}>
                        {formatCents(available, currency)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        Pending {formatCents(pending, currency)}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {data.mrr && Object.keys(data.mrr).length > 0 && (
        <div style={{ marginBottom: 16, fontSize: 13, color: 'var(--text-muted)' }}>
          Current monthly recurring revenue: <strong style={{ color: 'var(--text-primary)' }}>{formatMoneyMap(data.mrr)}</strong>
        </div>
      )}

      <div className="data-surface">
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--glass-border)', fontWeight: 600 }}>
          Active subscribers
        </div>
        {subs.length === 0 ? (
          <div style={{ padding: 24, color: 'var(--text-muted)' }}>No active subscriptions</div>
        ) : (
          <table className="admin-table admin-table--users admin-table--stack">
            <thead>
              <tr>
                <th>Customer</th><th>Plan</th><th>Amount</th><th>Status</th><th>Renews</th><th>Scheduled change</th><th />
              </tr>
            </thead>
            <tbody>
              {subs.map(s => (
                <tr key={s.id}>
                  <td data-label="Customer">
                    <div style={{ fontWeight: 600 }}>{s.name}</div>
                    <span className="cell-truncate" title={s.email} style={{ color: 'var(--text-muted)', fontSize: 12 }}>{s.email}</span>
                  </td>
                  <td data-label="Plan">{s.plan?.name || '—'}{s.payg_enabled ? ' · PAYG' : ''}</td>
                  <td data-label="Amount" style={{ fontVariantNumeric: 'tabular-nums' }}>{planAmount(s.plan)}</td>
                  <td data-label="Status"><span className="role-pill role-pill--member">{s.status || '—'}</span></td>
                  <td data-label="Renews" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    {s.current_period_end ? new Date(s.current_period_end).toLocaleString('en-GB', {
                      day: 'numeric', month: 'numeric', year: 'numeric',
                      hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
                    }) : '—'}
                  </td>
                  <td data-label="Scheduled change" style={{ fontSize: 13 }}>
                    {s.canceled_at
                      ? <span style={{ color: 'var(--danger, #dc2626)' }}>Cancels at period end</span>
                      : s.next_plan_name
                        ? <span style={{ color: '#d97706' }}>Downgrades to {s.next_plan_name}</span>
                        : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  </td>
                  <td data-label="Actions">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => onOpenInvoices?.({ id: s.id, name: s.name, email: s.email, plan: s.plan })}
                    >
                      <FaFileInvoiceDollar style={{ marginRight: 4 }} /> Invoices
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
};

const ResubscribesPanel = ({ rows, loading, onDelete, deletingId }) => {
  if (loading && rows.length === 0) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading…</div>;
  }
  if (!rows || rows.length === 0) {
    return (
      <div className="empty-state">
        <FaUndo className="empty-state__icon" />
        <h3 className="empty-state__title">No resubscribes yet</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
          When a workspace user re-subscribes a previously unsubscribed contact, it appears here.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="data-surface" style={{
        padding: '12px 16px', marginBottom: 12,
        background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.3)',
        fontSize: 13, color: 'var(--text-primary)',
      }}>
        Re-subscribing opted-out contacts carries sender-reputation risk. Review this activity for unusual patterns.
      </div>
      <div className="data-surface" style={{ overflowX: 'auto' }}>
        <table className="admin-table admin-table--stack">
          <thead>
            <tr>
              <th style={thStyle}>Contact</th>
              <th style={thStyle}>Workspace</th>
              <th style={thStyle}>Resubscribed by</th>
              <th style={thStyle}>IP address</th>
              <th style={thStyle}>When</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td data-label="Contact" style={tdStyle}>{r.email || `Contact #${r.contact_id ?? '—'}`}</td>
                <td data-label="Workspace" style={tdStyle}>{r.workspace_name || `Workspace #${r.workspace_id ?? '—'}`}</td>
                <td data-label="Resubscribed by" style={tdStyle}>{r.triggered_by || '—'}</td>
                <td data-label="IP address" style={tdStyle}>{r.ip_address || '—'}</td>
                <td data-label="When" style={tdStyle}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                <td data-label="Actions" style={{ ...tdStyle, textAlign: 'left' }}>
                  <button
                    className="btn btn--danger btn--sm"
                    onClick={() => onDelete(r)}
                    disabled={deletingId === r.id}
                  >
                    <FaTrash /> {deletingId === r.id ? 'Deleting…' : 'Delete'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

const thStyle = { textAlign: 'left', padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, color: 'var(--text-muted)' };
const tdStyle = { padding: '12px 14px', fontSize: 14, color: 'var(--text-primary)' };

const RowActionsMenu = ({ children }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const MENU_WIDTH = 190;

  useEffect(() => {
    if (!open) return undefined;
    const onDocMouseDown = (e) => {
      if (menuRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const toggle = () => {
    if (!open && triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 4, left: Math.max(8, r.right - MENU_WIDTH) });
    }
    setOpen(o => !o);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="row-menu__trigger"
        onClick={toggle}
        aria-label="Actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Actions"
      >
        <FaEllipsisV />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="row-menu__dropdown"
          role="menu"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>,
        document.querySelector('.app-wrapper') || document.body
      )}
    </>
  );
};

const QueueJobTable = ({ title, jobs, emptyMessage, formatJobTime, showException, onRetry, retryingId }) => (
  <div className="data-surface" style={{ overflowX: 'auto', marginBottom: 16 }}>
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--glass-border)', fontWeight: 600 }}>{title}</div>
    {jobs.length === 0 ? (
      <div style={{ padding: 24, color: 'var(--text-muted)' }}>{emptyMessage}</div>
    ) : (
      <table className="admin-table">
        <thead>
          <tr>
            <th>Job</th>
            <th>Owner</th>
            <th>Queue</th>
            <th>Status</th>
            <th>Created</th>
            <th>Runtime</th>
            {showException && <th>Error</th>}
            {onRetry && <th></th>}
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id}>
              <td style={{ fontSize: 13 }}>{job.name}</td>
              <td style={{ fontSize: 13 }}>{job.owner_email || '—'}</td>
              <td>{job.queue}</td>
              <td>{job.status || '—'}</td>
              <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{formatJobTime(job.created_at)}</td>
              <td>{job.runtime != null ? `${job.runtime.toFixed(2)}s` : '—'}</td>
              {showException && (
                <td style={{ fontSize: 12, color: 'var(--danger)', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={job.exception}>
                  {job.exception ? job.exception.split('\n')[0] : '—'}
                </td>
              )}
              {onRetry && (
                <td>
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() => onRetry(job.id)}
                    disabled={retryingId === job.id}
                  >
                    <FaRedo /> Retry
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

const OveragePanel = ({ prices, review, plans, loading, form, setForm, saving, onSave, onSync }) => {
  if (loading && (!prices || prices.length === 0) && !review) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading…</div>;
  }

  const high = review?.high_overage || [];
  const failed = review?.failed_charges || [];

  return (
    <>
      <div className="camp-card" style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Set overage unit price</div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
          Price per email beyond included quota. Leave plan blank for the platform default.
        </p>
        <form className="admin-overage-form" onSubmit={onSave} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Plan</label>
            <select
              className="luxury-modal-input"
              value={form.plan_id}
              onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
            >
              <option value="">Platform default</option>
              {(plans || []).filter((p) => p.price_cents > 0).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Unit price (cents)</label>
            <input
              className="luxury-modal-input"
              type="number"
              min="0"
              value={form.unit_price_cents}
              onChange={(e) => setForm({ ...form, unit_price_cents: e.target.value })}
              style={{ width: 120 }}
            />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Currency</label>
            <input
              className="luxury-modal-input"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              style={{ width: 80 }}
            />
          </div>
          <button className="btn btn--primary btn--sm" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save & sync Stripe'}
          </button>
        </form>
      </div>

      <div className="data-surface" style={{ overflowX: 'auto', marginBottom: 16 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--glass-border)', fontWeight: 600 }}>
          Overage prices
        </div>
        {(!prices || prices.length === 0) ? (
          <div style={{ padding: 24, color: 'var(--text-muted)' }}>No overage prices configured yet.</div>
        ) : (
          <table className="admin-table admin-table--stack">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Metric</th>
                <th>Unit price</th>
                <th>Stripe</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {prices.map((p) => (
                <tr key={p.id}>
                  <td data-label="Plan">{p.plan?.name || 'Platform default'}</td>
                  <td data-label="Metric">{p.metric}</td>
                  <td data-label="Unit price">{currencySymbol(p.currency)}{(p.unit_price_cents / 100).toFixed(2)}</td>
                  <td data-label="Stripe" style={{ fontSize: 12 }}>
                    {p.stripe_price_id
                      ? <span style={{ color: '#059669' }}>Synced</span>
                      : <span style={{ color: 'var(--text-muted)' }}>Not synced</span>}
                  </td>
                  <td data-label="Actions">
                    <button className="btn btn--secondary btn--sm" onClick={() => onSync(p)}>
                      <FaSync /> Re-sync
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="data-surface" style={{ overflowX: 'auto', marginBottom: 16 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--glass-border)', fontWeight: 600 }}>
          High overage accounts
        </div>
        {high.length === 0 ? (
          <div style={{ padding: 24, color: 'var(--text-muted)' }}>No overage usage this period.</div>
        ) : (
          <table className="admin-table admin-table--stack">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Plan</th>
                <th>Used / included</th>
                <th>Overage</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {high.map((row) => (
                <tr key={`${row.user_id}-${row.period_start}`}>
                  <td data-label="Customer">
                    <div style={{ fontWeight: 600 }}>{row.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{row.email}</div>
                  </td>
                  <td data-label="Plan">{row.plan || '—'}</td>
                  <td data-label="Used / included">{row.used_quantity?.toLocaleString()} / {row.included_quantity?.toLocaleString()}</td>
                  <td data-label="Overage" style={{ fontWeight: 700, color: '#b45309' }}>{row.overage_quantity?.toLocaleString()}</td>
                  <td data-label="Flags" style={{ fontSize: 12 }}>
                    {row.payg_enabled ? 'PAYG' : '—'}
                    {row.payg_overage_blocked ? ' · blocked' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {failed.length > 0 && (
        <div className="data-surface" style={{ overflowX: 'auto' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--glass-border)', fontWeight: 600 }}>
            Failed overage charges
          </div>
          <table className="admin-table admin-table--stack">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Qty</th>
                <th>Amount</th>
                <th>Period</th>
              </tr>
            </thead>
            <tbody>
              {failed.map((c) => (
                <tr key={c.id}>
                  <td data-label="Customer">{c.user?.email || c.user_id}</td>
                  <td data-label="Qty">{c.quantity}</td>
                  <td data-label="Amount">${(c.amount_cents / 100).toFixed(2)}</td>
                  <td data-label="Period" style={{ fontSize: 12 }}>{c.period_start} → {c.period_end}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

export default AdminPanel;
