import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FileDropzone } from "@/components/FileDropzone";

test("the dropzone is a label wrapped around a real file input", () => {
  const html = renderToStaticMarkup(
    createElement(FileDropzone, {
      id: "ocw-zip",
      accept: ".zip,application/zip",
      title: "Drop a course ZIP here",
      hint: "ZIP only",
      onFile: () => {},
    }),
  );

  expect(html).toContain("<label");
  expect(html).toContain('for="ocw-zip"');
  expect(html).toContain('id="ocw-zip"');
  expect(html).toContain('type="file"');
  expect(html).toContain('accept=".zip,application/zip"');
  expect(html).toContain('aria-describedby="ocw-zip-hint"');
  expect(html).toContain("Drop a course ZIP here");
  expect(html).toContain("ZIP only");
});

test("a disabled dropzone disables the file input", () => {
  const html = renderToStaticMarkup(
    createElement(FileDropzone, { id: "ocw-zip", disabled: true, onFile: () => {} }),
  );

  expect(html).toContain('type="file"');
  expect(html).toContain("disabled");
});
