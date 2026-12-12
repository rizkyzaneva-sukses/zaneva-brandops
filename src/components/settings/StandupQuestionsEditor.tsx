'use client';

import { useState, useEffect, useCallback } from 'react';
import type { StandupField, StandupSection } from '@/lib/standupConfig';
import SearchableSelect from '@/components/ui/SearchableSelect';

const ROLE_OPTIONS = [
  { value: 'brand_manager', label: 'Brand Manager' },
  { value: 'admin_marketplace', label: 'Admin Marketplace' },
  { value: 'public_relation', label: 'Public Relation' },
  { value: 'creative', label: 'Creative' },
  { value: 'rnd', label: 'R&D' },
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
];

export default function StandupQuestionsEditor({ onToast }: { onToast: (msg: string) => void }) {
  const [role, setRole] = useState('brand_manager');
  const [session, setSession] = useState<'pagi' | 'sore'>('pagi');
  const [sections, setSections] = useState<StandupSection[]>([]);
  const [isCustom, setIsCustom] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/standup-configs?role=${role}&session=${session}`);
    if (res.ok) {
      const data = await res.json();
      setSections(Array.isArray(data.sections) ? data.sections : []);
      setIsCustom(Boolean(data.is_custom));
    }
    setLoading(false);
  }, [role, session]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  function addSection() {
    setSections((prev) => [
      ...prev,
      {
        id: `sec_${Date.now()}`,
        section: 'Bagian Baru',
        fields: [{ key: `field_${Date.now()}`, label: 'Pertanyaan baru', type: 'textarea' }],
      },
    ]);
  }

  function removeSection(sIdx: number) {
    setSections((prev) => prev.filter((_, idx) => idx !== sIdx));
  }

  function updateSectionTitle(sIdx: number, title: string) {
    setSections((prev) => prev.map((s, idx) => (idx === sIdx ? { ...s, section: title } : s)));
  }

  function addField(sIdx: number) {
    setSections((prev) =>
      prev.map((s, idx) =>
        idx === sIdx
          ? {
              ...s,
              fields: [...s.fields, { key: `q_${Date.now()}`, label: '', type: 'textarea' as const }],
            }
          : s
      )
    );
  }

  function updateField(sIdx: number, fIdx: number, patch: Partial<StandupField>) {
    setSections((prev) =>
      prev.map((s, idx) =>
        idx === sIdx
          ? {
              ...s,
              fields: s.fields.map((f, j) => (j === fIdx ? { ...f, ...patch } : f)),
            }
          : s
      )
    );
  }

  function removeField(sIdx: number, fIdx: number) {
    setSections((prev) =>
      prev.map((s, idx) =>
        idx === sIdx ? { ...s, fields: s.fields.filter((_, j) => j !== fIdx) } : s
      )
    );
  }

  async function handleSave() {
    const cleaned = sections
      .map((s) => ({
        ...s,
        section: s.section.trim() || 'Pertanyaan',
        fields: s.fields
          .filter((f) => f.label.trim())
          .map((f, idx) => ({
            ...f,
            key:
              f.key.trim() ||
              f.label
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_|_$/g, '') ||
              `q_${idx}`,
            label: f.label.trim(),
          })),
      }))
      .filter((s) => s.fields.length > 0);

    if (cleaned.length === 0) {
      onToast('❌ Minimal 1 pertanyaan wajib diisi');
      return;
    }

    setSaving(true);
    const res = await fetch('/api/standup-configs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, session, sections: cleaned }),
    });
    setSaving(false);

    if (res.ok) {
      setIsCustom(true);
      onToast('✅ Pertanyaan Daily Sprint berhasil disimpan');
    } else {
      const err = await res.json().catch(() => ({}));
      onToast(`❌ ${err.error || 'Gagal menyimpan'}`);
    }
  }

  async function handleResetDefault() {
    if (!confirm('Kembalikan pertanyaan role & sesi ini ke template default sistem?')) return;
    setSaving(true);
    const res = await fetch(`/api/standup-configs?role=${role}&session=${session}`, { method: 'DELETE' });
    setSaving(false);
    if (res.ok) {
      const data = await res.json();
      setSections(data.sections || []);
      setIsCustom(false);
      onToast('↩️ Dikembalikan ke template default');
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 600 }}>Editor Pertanyaan Daily Sprint</h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Ubah pertanyaan Sprint Pagi &amp; Sore per role langsung dari UI tanpa perlu ubah kode.
            </p>
          </div>
          <span className={`badge ${isCustom ? 'status-on-track' : 'role-owner'}`}>
            {isCustom ? 'Custom DB' : 'Template Default'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ minWidth: 210 }}>
            <SearchableSelect
              value={role}
              onChange={(val) => setRole(val || 'brand_manager')}
              options={ROLE_OPTIONS}
            />
          </div>

          <div style={{ display: 'flex', gap: 4, background: 'var(--bg-surface)', padding: 3, borderRadius: 8, border: '1px solid var(--border)' }}>
            {(['pagi', 'sore'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSession(s)}
                style={{
                  padding: '6px 16px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  background: session === s ? 'var(--gold-fill)' : 'transparent',
                  color: session === s ? '#0B0B0B' : 'var(--text-secondary)',
                }}
              >
                {s === 'pagi' ? '☀️ Sprint Pagi' : '🌆 Sprint Sore'}
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-secondary btn-sm" onClick={addSection}>+ Tambah Section</button>
          {isCustom && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#F59E0B' }} onClick={handleResetDefault} disabled={saving}>
              ↩️ Reset Default
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Memuat pertanyaan...</div>
      ) : (
        sections.map((sec, sIdx) => (
          <div key={sec.id + sIdx} className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 }}>
              <input
                className="input"
                value={sec.section}
                onChange={(e) => updateSectionTitle(sIdx, e.target.value)}
                placeholder="Nama Section (mis. Planning Hari Ini)"
                style={{ fontWeight: 600, maxWidth: 360 }}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => addField(sIdx)}>+ Pertanyaan</button>
              <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#EF4444' }} onClick={() => removeSection(sIdx)}>Hapus Section</button>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {sec.fields.map((field, fIdx) => (
                <div key={field.key + fIdx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 120px auto', gap: 8, alignItems: 'center' }}>
                  <input
                    className="input"
                    value={field.label}
                    onChange={(e) => updateField(sIdx, fIdx, { label: e.target.value })}
                    placeholder="Teks pertanyaan..."
                  />
                  <input
                    className="input"
                    value={field.hint || ''}
                    onChange={(e) => updateField(sIdx, fIdx, { hint: e.target.value })}
                    placeholder="Hint opsional"
                  />
                  <SearchableSelect
                    value={field.type}
                    onChange={(val) => updateField(sIdx, fIdx, { type: (val as 'text' | 'textarea') || 'textarea' })}
                    options={[
                      { value: 'textarea', label: 'Paragraf' },
                      { value: 'text', label: '1 Baris' },
                    ]}
                  />
                  <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#EF4444' }} onClick={() => removeField(sIdx, fIdx)}>✕</button>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Menyimpan...' : '💾 Simpan Pertanyaan Sprint'}
        </button>
      </div>
    </div>
  );
}
