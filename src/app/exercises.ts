import { completedWorkingSets } from "../domain/performance";
import type {
  Exercise,
  LocalDate,
  TopSet,
  WorkoutTemplate
} from "../domain/types";

const slovakCollator = new Intl.Collator("sk", {
  sensitivity: "base",
  numeric: true
});

function foldAccents(text: string): string {
  return text
    .toLocaleLowerCase("sk")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function compareExercisesByGroupAndName(
  left: Exercise,
  right: Exercise
) {
  return (
    slovakCollator.compare(left.muscleGroup, right.muscleGroup) ||
    slovakCollator.compare(left.name, right.name)
  );
}

export function sortExercisesByGroupAndName(exercises: Exercise[]) {
  return [...exercises].sort(compareExercisesByGroupAndName);
}

export function exerciseMatchesSearch(exercise: Exercise, search: string) {
  const query = foldAccents(search.trim());
  if (!query) return true;

  return foldAccents(`${exercise.muscleGroup} ${exercise.name}`).includes(query);
}

export function resolveNextTemplateId(
  templates: WorkoutTemplate[],
  topSets: TopSet[],
  beforeDate?: LocalDate
): string | null {
  const active = [...templates]
    .filter((t) => !t.archivedAtMs && t.exercises.length > 0)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  if (active.length === 0) return null;

  const byId = new Map(active.map((t, idx) => [t.id, idx]));
  const eligibleSets = [...topSets]
    .filter(
      (s) =>
        s.templateId !== undefined &&
        byId.has(s.templateId) &&
        (beforeDate === undefined || s.date < beforeDate) &&
        completedWorkingSets(s).length > 0
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.updatedAtMs - b.updatedAtMs
    );

  const lastSet = eligibleSets.at(-1);
  if (!lastSet || !lastSet.templateId) {
    return active[0].id;
  }
  const lastIdx = byId.get(lastSet.templateId) ?? 0;
  return active[(lastIdx + 1) % active.length].id;
}
