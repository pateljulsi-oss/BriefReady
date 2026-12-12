import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, History, PlusCircle, RotateCcw } from 'lucide-react';
import type { BriefVersionSnapshot } from '../utils/versionHistory';

interface VersionHistoryPanelProps {
  versions: BriefVersionSnapshot[];
  onSaveVersion: () => void;
  onRestoreVersion: (snapshot: BriefVersionSnapshot) => void;
}

export default function VersionHistoryPanel({
  versions,
  onSaveVersion,
  onRestoreVersion,
}: VersionHistoryPanelProps) {
  const latestId = versions.length > 0 ? versions[versions.length - 1].id : null;
  const [expandedId, setExpandedId] = useState<string | null>(latestId);

  useEffect(() => {
    if (latestId) {
      setExpandedId(latestId);
    }
  }, [latestId]);

  const ordered = [...versions].reverse();

  return (
    <div className="bg-cream border border-umber/25 rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-umber/15">
        <div>
          <div className="flex items-center gap-2 text-plum">
            <History className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Version history</h2>
          </div>
          <p className="text-[11px] text-charcoal/70 mt-0.5">
            Recorded on confirmed changes or manual saves. Browser-local only (not cloud-synced).
          </p>
        </div>

        <button
          type="button"
          onClick={onSaveVersion}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded border border-plum/30 bg-parchment/55 hover:bg-parchment text-plum text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
        >
          <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Save version</span>
        </button>
      </div>

      {ordered.length === 0 ? (
        <p className="py-4 text-xs text-charcoal/70 leading-relaxed">
          No versions recorded yet for this request. Edit any brief field or checklist
          item and click <strong>Save version</strong> to capture a snapshot.
        </p>
      ) : (
        <div className="mt-3 divide-y divide-umber/15">
          {ordered.map((ver) => {
            const isExpanded = expandedId === ver.id;
            const isLatest = ver.id === latestId;

            return (
              <div key={ver.id} className="py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : ver.id)}
                    className="flex items-start gap-2 text-left flex-1 min-w-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-umber mt-0.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-umber mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-plum">
                          {ver.label}
                        </span>
                        {isLatest && (
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-plum text-cream">
                            Latest
                          </span>
                        )}
                        <span className="text-xs font-medium text-charcoal break-words">
                          {ver.summary}
                        </span>
                      </div>
                      <p className="text-[11px] text-umber mt-0.5">
                        {new Date(ver.createdAt).toLocaleString()} &middot;{' '}
                        {ver.resolvedCount}/{ver.totalCount} categories settled
                      </p>
                    </div>
                  </button>

                  {!isLatest && (
                    <button
                      type="button"
                      onClick={() => onRestoreVersion(ver)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[34px] rounded border border-umber/30 bg-parchment/50 hover:bg-parchment text-xs text-umber hover:text-plum font-medium shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="pl-5 space-y-1.5">
                    {ver.changedFields.length === 0 ? (
                      <p className="text-[11px] text-charcoal/70 italic">
                        Initial baseline snapshot from verified analysis.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-[11px]">
                        {ver.changedFields.map((diff, idx) => (
                          <li
                            key={idx}
                            className="p-2 rounded bg-parchment/55 border border-umber/15 space-y-0.5"
                          >
                            <p className="font-semibold text-plum">{diff.label}</p>
                            <p className="text-umber line-through break-words">
                              Before: {diff.before}
                            </p>
                            <p className="text-charcoal font-medium break-words">
                              After: {diff.after}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
