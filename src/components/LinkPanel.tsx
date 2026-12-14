import React, { useState } from 'react'
import {
  Link2,
  Unlink,
  AlignLeft,
  Move,
  Clock,
  Trash2,
  MousePointer,
  Lock,
  Eye,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Layers,
  GitCommit,
  Plus,
} from 'lucide-react'
import { useEditor } from '../store'
import type { LinkRuleType, LinkSet, ParentRelationship, GroupInstance } from '../types'

export function LinkPanel() {
  const clips = useEditor((s) => s.clips)
  const selectedClipId = useEditor((s) => s.selectedClipId)
  const linkSets = useEditor((s) => s.linkSets)
  const parentRelationships = useEditor((s) => s.parentRelationships)
  const groups = useEditor((s) => s.groups)
  const selectedClipIds = useEditor((s) => s.selectedClipIds)
  const createLinkSet = useEditor((s) => s.createLinkSet)
  const removeLinkSet = useEditor((s) => s.removeLinkSet)
  const toggleLinkRule = useEditor((s) => s.toggleLinkRule)
  const arrangeLinkedElements = useEditor((s) => s.arrangeLinkedElements)
  const createParentRelationship = useEditor((s) => s.createParentRelationship)
  const removeParentRelationship = useEditor((s) => s.removeParentRelationship)
  const createGroup = useEditor((s) => s.createGroup)
  const removeGroup = useEditor((s) => s.removeGroup)

  const activeClip = clips.find((c) => c.id === selectedClipId) || clips[0]

  // Find active link set containing active clip
  const activeLinkSet = activeClip
    ? linkSets.find((ls) => ls.memberIds.includes(activeClip.id))
    : linkSets[0]

  const activeParentRel = activeClip
    ? parentRelationships.find((pr) => pr.childId === activeClip.id || pr.parentId === activeClip.id)
    : parentRelationships[0]

  const activeGroup = activeClip
    ? groups.find((g) => g.memberIds.includes(activeClip.id))
    : groups[0]

  const [linkTargetId, setLinkTargetId] = useState<string>('')
  const [arrangedNotice, setArrangedNotice] = useState(false)

  const handleCreateNewLink = () => {
    if (!activeClip || !linkTargetId || activeClip.id === linkTargetId) return
    createLinkSet([activeClip.id, linkTargetId])
    setLinkTargetId('')
  }

  const handleArrange = (linkSetId: string) => {
    arrangeLinkedElements(linkSetId)
    setArrangedNotice(true)
    setTimeout(() => setArrangedNotice(false), 2500)
  }

  return (
    <div data-testid="link-panel" className="p-3 text-xs text-ink-200 select-none space-y-4 overflow-y-auto h-full">
      {/* Active LinkSet Section */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium text-ink-200">
            Link sets{linkSets.length > 0 && ` (${linkSets.length})`}
          </span>
          {activeLinkSet && (
            <button
              type="button"
              data-testid="unlink-set-btn"
              onClick={() => removeLinkSet(activeLinkSet.id)}
              className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300"
            >
              <Unlink size={11} />
              <span>Unlink Set</span>
            </button>
          )}
        </div>

        {activeLinkSet ? (
          <div data-testid="active-link-card" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-semibold text-ink-100 text-xs">{activeLinkSet.name}</span>
              <span className="text-xs text-ink-400">
                {activeLinkSet.memberIds.length} members
              </span>
            </div>

            {/* Linked Members List */}
            <ul aria-label="Members" className="space-y-1">
              {activeLinkSet.memberIds.map((id) => {
                const name = clips.find((clip) => clip.id === id)?.name || id
                return (
                  <li key={id} title={name} aria-current={id === activeClip?.id} className="truncate text-ink-400 aria-[current=true]:text-ink-100">
                    {name}
                  </li>
                )
              })}
            </ul>

            {/* Link Rules Toggles */}
            <div className="space-y-1.5 pt-2 border-t border-ink-800">
              <span className="text-ink-300 block">
                Sync
              </span>

              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { key: 'motion', label: 'Motion', icon: Move },
                  { key: 'duration', label: 'Duration', icon: Clock },
                  { key: 'delete', label: 'Delete', icon: Trash2 },
                  { key: 'selection', label: 'Selection', icon: MousePointer },
                  { key: 'visibility', label: 'Visibility', icon: Eye },
                  { key: 'lock', label: 'Lock', icon: Lock },
                ].map(({ key, label, icon: Icon }) => {
                  const active = activeLinkSet.rules[key as LinkRuleType]
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`rule-toggle-${key}`}
                      aria-pressed={active}
                      title={`Toggle ${label} synchronization rule`}
                      aria-label={`Toggle ${label} rule`}
                      onClick={() => toggleLinkRule(activeLinkSet.id, key as LinkRuleType)}
                      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left text-xs transition-colors truncate ${
                        active
                          ? 'border-brand/60 bg-brand/15 text-white font-medium'
                          : 'border-ink-800 bg-ink-900 text-ink-400 hover:text-ink-200'
                      }`}
                    >
                      <Icon size={12} className={active ? 'text-brand-400 shrink-0' : 'text-ink-500 shrink-0'} />
                      <span className="truncate">{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Arrange Linked Elements Action */}
            <div className="pt-2 border-t border-ink-800">
              <button
                type="button"
                data-testid="arrange-linked-btn"
                onClick={() => handleArrange(activeLinkSet.id)}
                className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg bg-ink-800 hover:bg-ink-700 border border-ink-700 text-ink-100 font-medium text-xs transition-colors truncate"
                title="Horizontally aligns linked elements in time while preserving separate tracks and untouched unrelated clips"
                aria-label="Arrange linked elements"
              >
                <AlignLeft size={13} className="text-brand-400 shrink-0" />
                <span className="truncate">Arrange Linked Elements</span>
              </button>

              {arrangedNotice && (
                <div role="status" data-testid="arrange-success-alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 size={12} />
                  <span>Linked elements aligned on separate tracks.</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-ink-400">
            {!activeClip && <p>Add clips to link them.</p>}
            {activeClip && (
              <div className="flex gap-2">
                <select
                  data-testid="link-target-select"
                  aria-label="Link target clip"
                  value={linkTargetId}
                  onChange={(e) => setLinkTargetId(e.target.value)}
                  className="min-w-0 flex-1 h-9 px-2 rounded bg-ink-900 border border-ink-700 text-xs text-ink-200"
                >
                  <option value="">Select clip to link...</option>
                  {clips
                    .filter((c) => c.id !== activeClip.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  data-testid="create-linkset-btn"
                  disabled={!linkTargetId}
                  onClick={handleCreateNewLink}
                  className="h-9 px-3 rounded bg-brand text-white font-medium text-xs disabled:opacity-40"
                >
                  Link
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Parenting Section */}
      <div className="space-y-2 pt-2 border-t border-ink-800">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium text-ink-200">
            Parenting
          </span>
          <button
            type="button"
            data-testid="add-null-btn"
            onClick={() => useEditor.getState().addNullObject()}
            title="Create an invisible transform controller for linked clips"
            className="min-h-9 rounded bg-ink-800 px-3 text-ink-100 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            + Null
          </button>
          {activeParentRel && (
            <button
              type="button"
              data-testid="remove-parenting-btn"
              onClick={() => removeParentRelationship(activeParentRel.childId)}
              className="text-xs text-red-400 hover:text-red-300"
            >
              Unparent
            </button>
          )}
        </div>

        {activeParentRel ? (
          <div data-testid="parent-relationship-card" className="break-words space-y-1">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-ink-200">
              <span className="text-ink-400">Child</span>
              <span>{clips.find((c) => c.id === activeParentRel.childId)?.name || activeParentRel.childId}</span>
              <span className="text-ink-400">Parent</span>
              <span>{clips.find((c) => c.id === activeParentRel.parentId)?.name || activeParentRel.parentId}</span>
            </div>
          </div>
        ) : (
          <div className="text-ink-400">
            Assign a parent in the inspector.
          </div>
        )}
      </div>

      {/* Spatial Groups Section */}
      <div className="space-y-2 pt-2 border-t border-ink-800">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium text-ink-200">
            Groups{groups.length > 0 && ` (${groups.length})`}
          </span>
          <button
            type="button"
            data-testid="group-selection-btn"
            disabled={(selectedClipIds || []).length < 2}
            onClick={() => useEditor.getState().groupSelection()}
            title="Select two or more clips to group (Ctrl+G)"
            className="min-h-9 rounded bg-ink-800 px-3 text-ink-100 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:text-ink-400"
          >
            Group selection
          </button>
        </div>

        {activeGroup ? (
          <div data-testid="active-group-card" className="break-words flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-2">
              <Layers size={13} className="text-brand-400" />
              <span className="font-medium text-ink-200">{activeGroup.name}</span>
              <span className="text-xs text-ink-400">({activeGroup.memberIds.length} items)</span>
            </div>
            <button
              type="button"
              data-testid="ungroup-btn"
              onClick={() => removeGroup(activeGroup.id)}
              className="text-xs text-red-400 hover:text-red-300"
            >
              Ungroup
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
