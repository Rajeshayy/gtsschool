"use strict";
const { applyReviewedSql } = require("./apply-reviewed-student-sql.cjs");
applyReviewedSql("attendance").catch(() => {
  console.error("Attendance migration configuration rejected.");
  process.exitCode = 1;
});
