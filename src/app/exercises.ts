import type { Exercise } from "../domain/types";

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
