import React from 'react';
import type { VpamCursor, VpamNode, VpamSlot } from '../utils/vpamAst';

interface VpamViewProps {
  root: VpamSlot;
  cursor: VpamCursor;
  onSelectCursor: (cursor: VpamCursor) => void;
}

/**
 * Interactive Casio fx-580VN X Natural-V.P.A.M. renderer.
 * Displays real fillable boxes (□) for integrals (3 boxes), fractions (2 boxes),
 * roots, powers, log_a(b), d/dx, and |x|. Click any box to jump straight into it!
 */
export const VpamView: React.FC<VpamViewProps> = ({ root, cursor, onSelectCursor }) => {
  const renderSlot = (slot: VpamSlot, compact = false, isRoot = false) => {
    const isFocusedSlot = cursor.slotId === slot.id;
    const isEmpty = slot.nodes.length === 0;

    return (
      <span
        key={slot.id}
        className={`vp-slot ${compact ? 'compact' : ''} ${isEmpty && !isRoot ? 'empty-box' : ''} ${
          isFocusedSlot ? 'active-slot' : ''
        }`}
        onClick={(e) => {
          e.stopPropagation();
          onSelectCursor({ slotId: slot.id, index: slot.nodes.length });
        }}
      >
        {isEmpty ? (
          isFocusedSlot ? (
            <span className="vp-caret" />
          ) : isRoot ? (
            <span className="vp-placeholder">0</span>
          ) : (
            <span className="vp-empty-sq" />
          )
        ) : (
          <>
            {slot.nodes.map((node, idx) => (
              <React.Fragment key={idx}>
                {isFocusedSlot && cursor.index === idx && <span className="vp-caret" />}
                {renderNode(node, slot.id, idx)}
              </React.Fragment>
            ))}
            {isFocusedSlot && cursor.index === slot.nodes.length && <span className="vp-caret" />}
          </>
        )}
      </span>
    );
  };

  const renderNode = (node: VpamNode, parentSlotId: string, idx: number): React.ReactNode => {
    switch (node.kind) {
      case 'char':
        return (
          <span
            className="vp-tok"
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const after = e.clientX - rect.left > rect.width / 2;
              onSelectCursor({ slotId: parentSlotId, index: after ? idx + 1 : idx });
            }}
          >
            {node.value}
          </span>
        );

      case 'frac':
        return (
          <span className="vp-frac">
            <span className="vp-frac-num">{renderSlot(node.num, true)}</span>
            <span className="vp-frac-bar" />
            <span className="vp-frac-den">{renderSlot(node.den, true)}</span>
          </span>
        );

      case 'sqrt':
        return (
          <span className="vp-rad">
            <span className="vp-rad-sign">√</span>
            <span className="vp-rad-body">{renderSlot(node.body)}</span>
          </span>
        );

      case 'cbrt':
        return (
          <span className="vp-rad">
            <span className="vp-rad-deg-fixed">3</span>
            <span className="vp-rad-sign">√</span>
            <span className="vp-rad-body">{renderSlot(node.body)}</span>
          </span>
        );

      case 'nroot':
        return (
          <span className="vp-rad">
            <span className="vp-rad-deg">{renderSlot(node.deg, true)}</span>
            <span className="vp-rad-sign">√</span>
            <span className="vp-rad-body">{renderSlot(node.body)}</span>
          </span>
        );

      case 'pow':
        return <sup className="vp-pow">{renderSlot(node.exp, true)}</sup>;

      case 'logbase':
        return (
          <span className="vp-log">
            <span className="vp-fn-lbl">log</span>
            <sub className="vp-log-base">{renderSlot(node.base, true)}</sub>
            <span className="vp-paren">(</span>
            {renderSlot(node.body)}
            <span className="vp-paren">)</span>
          </span>
        );

      case 'abs':
        return (
          <span className="vp-abs">
            <span className="vp-abs-bar">|</span>
            {renderSlot(node.body)}
            <span className="vp-abs-bar">|</span>
          </span>
        );

      case 'integral':
        return (
          <span className="vp-integral">
            <span className="vp-int-col">
              <span className="vp-int-lim">{renderSlot(node.upper, true)}</span>
              <span className="vp-int-sym">∫</span>
              <span className="vp-int-lim">{renderSlot(node.lower, true)}</span>
            </span>
            <span className="vp-paren">(</span>
            {renderSlot(node.body)}
            <span className="vp-paren">)</span>
            <span className="vp-dx">dx</span>
          </span>
        );

      case 'deriv':
        return (
          <span className="vp-deriv">
            <span className="vp-frac vp-deriv-frac">
              <span className="vp-frac-num">d</span>
              <span className="vp-frac-bar" />
              <span className="vp-frac-den">dx</span>
            </span>
            <span className="vp-paren">(</span>
            {renderSlot(node.body)}
            <span className="vp-paren">)</span>
            <span className="vp-deriv-at">
              <span className="vp-deriv-bar">|</span>
              <span className="vp-deriv-sub">
                <span>x=</span>
                {renderSlot(node.at, true)}
              </span>
            </span>
          </span>
        );
    }
  };

  return (
    <div
      className="vp-root-stage"
      onClick={() => onSelectCursor({ slotId: root.id, index: root.nodes.length })}
    >
      {renderSlot(root, false, true)}
    </div>
  );
};
