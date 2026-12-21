import type { ReactNode } from "react";
import type { QuestionType } from "@/lib/types";
import { IconCheckCircle, IconDoc, IconGrid, IconUpload } from "@/components/ui/icons";

export const QUESTION_TYPES: { value: QuestionType; label: string; icon: ReactNode }[] = [
  { value: "text", label: "Text Input", icon: <IconDoc size={22} /> },
  { value: "single", label: "Single Select", icon: <IconCheckCircle size={22} /> },
  { value: "multi", label: "Multi Select", icon: <IconGrid size={22} /> },
  { value: "file", label: "File Upload", icon: <IconUpload size={22} /> },
];

export const questionTypeLabel = (t: QuestionType) => QUESTION_TYPES.find((x) => x.value === t)?.label ?? t;
export const questionTypeIcon = (t: QuestionType) => QUESTION_TYPES.find((x) => x.value === t)?.icon;
