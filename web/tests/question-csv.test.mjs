import test from "node:test";
import assert from "node:assert/strict";
import { csvToQuestions, parseCsv, parseDifficulty, questionCsvTemplate } from "../src/lib/question-csv.ts";

test("parseCsv handles quotes, escaped quotes, newlines in cells, BOM and semicolons", () => {
  assert.deepEqual(parseCsv('﻿a;b\r\n"x;1";"say ""hi""\nok"\r\n'), [["a", "b"], ["x;1", 'say "hi"\nok']]);
  assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
});

test("parseDifficulty accepts Indonesian and English labels", () => {
  assert.equal(parseDifficulty("Sangat  Sulit"), "VERY_HARD");
  assert.equal(parseDifficulty("mudah"), "EASY");
  assert.equal(parseDifficulty("HARD"), "HARD");
  assert.equal(parseDifficulty("gampang"), null);
});

test("template round-trips into four valid questions with one correct key each", () => {
  const { rows, errors } = csvToQuestions(questionCsvTemplate());
  assert.equal(errors.length, 0);
  assert.deepEqual(rows.map((r) => r.difficulty), ["EASY", "MEDIUM", "HARD", "VERY_HARD"]);
  for (const r of rows) assert.equal(r.options.filter((o) => o.isCorrect).length, 1);
  assert.equal(rows[2].options.length, 5);
});

test("row errors are reported with file line numbers", () => {
  const csv = "tingkat,soal,opsi_a,opsi_b,opsi_c,opsi_d,opsi_e,kunci\nMudah,Soal yang valid,1,2,3,4,,A\nMudah,Soal kunci ke E kosong,1,2,3,4,,E\nX,ab,1,2,,,,A\n";
  const { rows, errors } = csvToQuestions(csv);
  assert.equal(rows.length, 1);
  assert.deepEqual(errors.map((e) => e.line), [3, 4]);
  assert.match(errors[0].message, /kunci E/);
  assert.match(errors[1].message, /tingkat/);
});

test("missing required columns rejects the whole file", () => {
  const { rows, errors } = csvToQuestions("soal,opsi_a\nx,y\n");
  assert.equal(rows.length, 0);
  assert.match(errors[0].message, /Kolom wajib/);
});
