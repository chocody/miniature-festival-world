"use client";

import type { ReactNode } from "react";
import type { FlowState } from "@/core/flow";
import { useEventCopy } from "./EventCopyContext";
import { PRIMARY_ACTION_PROPS, UI_CLASSES } from "./uiClasses";

export interface FlowStepPlaceholderProps {
  step: FlowState;
  nextLabel?: string;
  onNext?: () => void;
  /** Rendered in the header row, right of the title (MFW-154: the landing's start button). */
  action?: ReactNode;
  /** Replaces the step's hint (MFW-173: the tree overview). */
  hint?: string;
}

/** Stand-in for flow steps whose real UI arrives in later tickets. Shows the step's Thai title and hint (MFW-55). */
export function FlowStepPlaceholder({ step, nextLabel = "ถัดไป", onNext, action, hint }: FlowStepPlaceholderProps) {
  const copy = useEventCopy().flowSteps[step];
  const shownHint = hint ?? copy.hint;
  return (
    <section className="flex w-full flex-col items-start gap-1">
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2 className={UI_CLASSES.title}>{copy.title}</h2>
        {action}
      </div>
      {shownHint && <p className={UI_CLASSES.caption}>{shownHint}</p>}
      {onNext && (
        <button {...PRIMARY_ACTION_PROPS} type="button" onClick={onNext} className={`${UI_CLASSES.primaryButton} mt-2`}>
          {nextLabel}
        </button>
      )}
    </section>
  );
}
