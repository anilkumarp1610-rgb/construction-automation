import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import Pagination from '@/components/Pagination';
import ExportButton from '@/components/ExportButton';
import SearchInput from '@/components/SearchInput';
import SortableHeader from '@/components/SortableHeader';
import { TableSkeleton } from '@/components/ui/skeleton';
import { usePagination } from '@/hooks/usePagination';
import { useSort } from '@/hooks/useSort';
import { api } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';

const ROLES = ['Admin', 'User'];
const EXPORT_COLUMNS = [
  { key: 'user_code', label: 'User Code' },
  { key: 'user_name', label: 'Name' },
  { key: 'mobile_number', label: 'Mobile' },
  { key: 'email', label: 'Email' },
  { key: 'role', label: 'Role' },
  { key: 'is_active', label: 'Active' }
];

function emptyForm() {
  return { user_name: '', mobile_number: '', email: '', password: '', role: 'User', is_active: true };
}

export default function Users() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingUserCode, setEditingUserCode] = useState('');
  const [form, setForm] = useState(emptyForm());
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState('');

  function load() {
    setLoading(true);
    api.users.list().then(setUsers).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }

  useEffect(load, []);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setOpen(true);
  }

  function openEdit(u) {
    setEditingId(u.id);
    setEditingUserCode(u.user_code);
    setForm({ user_name: u.user_name, mobile_number: u.mobile_number, email: u.email, password: '', role: u.role, is_active: u.is_active });
    setOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (editingId) {
        const payload = { ...form };
        if (!payload.password) delete payload.password;
        await api.users.update(editingId, payload);
        toast('User updated');
      } else {
        await api.users.create(form);
        toast('User created');
      }
      setOpen(false);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(u) {
    setUsers((prev) => prev.map((r) => (r.id === u.id ? { ...r, is_active: !r.is_active } : r)));
    try {
      await api.users.update(u.id, { user_name: u.user_name, mobile_number: u.mobile_number, email: u.email, role: u.role, is_active: !u.is_active });
      load();
    } catch (err) {
      setUsers((prev) => prev.map((r) => (r.id === u.id ? { ...r, is_active: u.is_active } : r)));
      toast(err.message, { variant: 'error' });
    }
  }

  async function handleDelete(u) {
    const ok = await confirm(`Delete user "${u.user_name}"? This cannot be undone.`, {
      title: 'Delete user',
      confirmLabel: 'Delete',
      variant: 'destructive'
    });
    if (!ok) return;
    try {
      await api.users.remove(u.id);
      toast('User deleted');
      load();
    } catch (err) {
      setError(err.message);
      toast(err.message, { variant: 'error' });
    }
  }

  const filteredUsers = useMemo(() => {
    if (!query.trim()) return users;
    const q = query.toLowerCase();
    return users.filter((u) => [u.user_code, u.user_name, u.mobile_number, u.email, u.role].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [users, query]);

  const { sortKey, sortDir, toggleSort, sortedRows } = useSort(filteredUsers, 'user_name');
  const { page, setPage, pageSize, setPageSize, pageCount, total, paginatedRows } = usePagination(sortedRows);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">USERS</h1>
          <p className="text-sm text-muted-foreground">Admin-only user management — login is by email or mobile number</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openCreate}><Plus className="h-4 w-4" /> New User</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingId ? 'Edit User' : 'Create New User'}</DialogTitle>
              <DialogDescription>{editingId ? 'Leave password blank to keep it unchanged.' : 'New users can log in with either their email or mobile number.'}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {editingId && (
                <div className="flex flex-col gap-1.5">
                  <Label>User Code</Label>
                  <Input value={editingUserCode} disabled className="font-mono text-muted-foreground" />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="user_name">User Name</Label>
                <Input id="user_name" required value={form.user_name} onChange={(e) => setForm({ ...form, user_name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mobile_number">Mobile Number</Label>
                  <Input id="mobile_number" required value={form.mobile_number} onChange={(e) => setForm({ ...form, mobile_number: e.target.value })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="password">{editingId ? 'New Password (optional)' : 'Password'}</Label>
                  <Input id="password" type="password" required={!editingId} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Role</Label>
                  <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                Active
              </label>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving…' : editingId ? 'Save Changes' : 'Create User'}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {error && !open && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="flex items-center justify-between gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search users…" className="w-64" />
        <ExportButton rows={filteredUsers} filename="users" columns={EXPORT_COLUMNS} sheetName="Users" />
      </div>

      <div className="overflow-x-auto rounded-md border border-border">
        {loading ? (
          <TableSkeleton columns={7} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-muted-foreground">
              <tr>
                <SortableHeader label="User Code" sortKeyName="user_code" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHeader label="Name" sortKeyName="user_name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHeader label="Mobile" sortKeyName="mobile_number" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHeader label="Email" sortKeyName="email" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <SortableHeader label="Role" sortKeyName="role" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <th className="px-3 py-2">Active</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.map((u) => (
                <tr key={u.id} className="border-t border-border">
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{u.user_code}</td>
                  <td className="px-3 py-2">{u.user_name}</td>
                  <td className="px-3 py-2">{u.mobile_number}</td>
                  <td className="px-3 py-2">{u.email}</td>
                  <td className="px-3 py-2"><Badge variant={u.role === 'Admin' ? 'default' : 'outline'}>{u.role}</Badge></td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Switch checked={!!u.is_active} onCheckedChange={() => toggleActive(u)} />
                      <Badge variant={u.is_active ? 'success' : 'destructive'}>{u.is_active ? 'Active' : 'Inactive'}</Badge>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEdit(u)} className="text-muted-foreground hover:text-primary">
                        <Pencil className="h-4 w-4" />
                      </button>
                      {u.id !== currentUser?.id && (
                        <button onClick={() => handleDelete(u)} className="text-muted-foreground hover:text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    {query ? 'No users match your search.' : 'No users yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      <Pagination page={page} pageSize={pageSize} pageCount={pageCount} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} />
    </div>
  );
}
