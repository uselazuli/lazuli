// The error add throws for input the person can fix: each problem is a line naming what to write.
export class AddInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "AddInputError";
    this.code = "ADD_INPUT";
    this.problems = problems;
  }
}
