import React, { useState } from 'react';
import { Plus, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { ROLE_DEFINITIONS, useAuth } from '../context/AuthContext';
import type { RoleId } from '../types/auth';

interface UsersRolesModalProps {
  open: boolean;
  onClose: () => void;
}

export function UsersRolesModal({ open, onClose }: UsersRolesModalProps) {
  const { users, currentUser, permissions, addUser, updateUserRole, deleteUser } = useAuth();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('user2025');
  const [role, setRole] = useState<RoleId>('manager');

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canManageUsers || !name.trim() || !email.trim()) return;
    addUser({
      name: name.trim(),
      title: title.trim() || 'Специалист проекта',
      email: email.trim(),
      password: password.trim() || 'user2025',
      role,
    });
    setName('');
    setTitle('');
    setEmail('');
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-lg shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden text-[#111]"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-[#111]">
                Справочник пользователей и ролей ({users.length})
              </h2>
              <p className="text-xs text-slate-700">
                Управление учётными записями и правами доступа в PMP ЕСУП
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-[#111] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!permissions.canManageUsers && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-950 font-medium">
              Изменение пользователей и ролей доступно только роли «Администратор».
            </div>
          )}

          {permissions.canManageUsers && (
            <form
              onSubmit={handleCreate}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 text-xs"
            >
              <div className="font-bold text-[#111] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-blue-600" />
                <span>Добавить пользователя</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  placeholder="ФИО пользователя..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="sm:col-span-4 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111]"
                />
                <input
                  type="text"
                  placeholder="Должность"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111]"
                />
                <input
                  type="email"
                  required
                  placeholder="email@pmp-esup.ru"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded text-[#111]"
                />
                <input
                  type="text"
                  placeholder="Пароль"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-[#111]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700">Роль:</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as RoleId)}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-[#111]"
                  >
                    {ROLE_DEFINITIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Создать пользователя</span>
                </button>
              </div>
            </form>
          )}

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold uppercase tracking-wider text-slate-700">
                  <th className="py-2.5 px-3">Пользователь</th>
                  <th className="py-2.5 px-3">Email / Пароль</th>
                  <th className="py-2.5 px-3">Роль в системе</th>
                  <th className="py-2.5 px-3 text-right">Удалить</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#111]">
                          {u.name}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-semibold text-blue-700">
                              (вы)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-700">{u.title}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-[#111]">
                        <div>{u.email}</div>
                        <div className="text-slate-700">Пароль: {u.password}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          disabled={!permissions.canManageUsers}
                          value={u.role}
                          onChange={(e) => updateUserRole(u.id, e.target.value as RoleId)}
                          className="px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded text-[#111] disabled:bg-slate-100"
                        >
                          {ROLE_DEFINITIONS.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {permissions.canManageUsers && !isSelf && (
                          <button
                            type="button"
                            onClick={() => deleteUser(u.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer"
                            title="Удалить пользователя"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
