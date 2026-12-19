import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { authApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, Field, PageHeader, inputCls } from '../components/common/ui';

export const ProfilePage: React.FC = () => {
  const { user, setUser, pushNotification } = useAppStore();
  const [name, setName] = useState(user?.name || '');
  const [org, setOrg] = useState(user?.organisation || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await authApi.updateMe({
        name,
        organisation: org,
        ...(newPassword ? { current_password: currentPassword, new_password: newPassword } : {}),
      });
      setUser(updated);
      setCurrentPassword('');
      setNewPassword('');
      pushNotification('Profile updated', 'Changes saved.', 'success');
    } catch (err) {
      pushNotification('Update failed', getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader badge="Account" title="User Profile" subtitle="Manage your organiser profile and password." />
      <form onSubmit={handleSave} className="panel-card space-y-4 p-6">
        <Field label="Email (read-only)">
          <input className={`${inputCls} opacity-60`} value={user?.email || ''} disabled />
        </Field>
        <Field label="Full Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Organisation">
          <input className={inputCls} value={org} onChange={(e) => setOrg(e.target.value)} />
        </Field>
        <div className="border-t border-[#171918]/10 pt-4 space-y-3">
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#171918]/50">Change Password (Optional)</div>
          <Field label="Current Password">
            <input type="password" className={inputCls} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </Field>
          <Field label="New Password (8+ chars)">
            <input type="password" className={inputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
        </div>
        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? 'Saving…' : 'Save Changes'}
        </Button>
      </form>
    </div>
  );
};
