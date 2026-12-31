import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DEFAULT_TEXTS, escapeHtml } from "../src/lib.mjs";
import { findBrowser, renderAndVerifyPdf } from "../src/pdf.mjs";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("PDF link verification integration", () => {
  let tmpDir;
  let distDir;
  let links;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-pdf-test-"));
    distDir = path.join(tmpDir, "dist");

    // Two made-up products reusing photos already committed in the repository
    const sampleConfig = {
      brand: "Test Atelier",
      subtitle: "Integration Fixture",
      lang: "es",
      theme: "fresco",
      whatsapp: "573000000000",
      whatsappDisplay: "+57 300 000 0000",
      message: "Hi, I saw {name} ({code}) in the catalog.",
      minPhotos: 1,
      photosDir: path.join(ROOT, "photos"),
      cover: "banca-celeste-1",
      socials: [
        { type: "instagram", label: "Instagram", text: "@testatelier", url: "https://example.com/instagram" },
      ],
      sections: [
        {
          name: "Featured",
          products: [
            { code: "T01", name: "Nordic Bench", description: "Sample product one.", photos: ["banca-celeste-1"] },
            { code: "T02", name: "Oak Dresser", description: "Sample product two.", photos: ["comoda-marquesa-1"] },
          ],
        },
      ],
      texts: DEFAULT_TEXTS,
    };

    const configPath = path.join(tmpDir, "catalog.json");
    fs.writeFileSync(configPath, JSON.stringify(sampleConfig, null, 2));
    await run(process.execPath, [path.join(ROOT, "src/build.mjs"), configPath, distDir], { cwd: ROOT });
    links = JSON.parse(fs.readFileSync(path.join(distDir, "links.json"), "utf8"));
  });

  after(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("reports a clear error when no browser is available", async () => {
    assert.equal(findBrowser([]), undefined);
    await assert.rejects(
      () => renderAndVerifyPdf({ distDir, executablePath: null }),
      /No Chrome\/Edge\/Chromium found/
    );
  });

  test("passes when every expected link is present in the rendered PDF", async () => {
    const executablePath = findBrowser();
    if (!executablePath) {
      assert.fail("No Chrome/Edge/Chromium browser available; set BROWSER_PATH to run PDF integration tests.");
    }

    const result = await renderAndVerifyPdf({ distDir, executablePath });

    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.unexpected, []);
    assert.equal(result.numPages, links.pages);
    assert.ok(result.sizeBytes > 0, "Expected non-empty PDF output");
    assert.ok(fs.existsSync(result.pdfPath), "Expected catalog.pdf on disk");

    const expectedUrls = [links.general, ...links.products.map(p => p.url), ...links.socials];
    for (const url of expectedUrls) {
      assert.ok(result.found.includes(url), `Expected link in PDF: ${url}`);
    }
  });

  test("fails when an expected product link is missing from the PDF", async () => {
    const executablePath = findBrowser();
    if (!executablePath) {
      assert.fail("No Chrome/Edge/Chromium browser available; set BROWSER_PATH to run PDF integration tests.");
    }

    const brokenDist = path.join(tmpDir, "dist-missing-link");
    fs.cpSync(distDir, brokenDist, { recursive: true });

    // Replace the second product's link with the general WhatsApp link so all images stay
    // linked to WhatsApp and no unexpected links appear; only the missing-link check should fail.
    const missingUrl = links.products[1].url;
    const htmlPath = path.join(brokenDist, "catalog.html");
    const html = fs.readFileSync(htmlPath, "utf8");
    const brokenHtml = html.replaceAll(escapeHtml(missingUrl), escapeHtml(links.general));
    assert.notEqual(brokenHtml, html, "Expected product link to exist in generated HTML");
    fs.writeFileSync(htmlPath, brokenHtml);

    const result = await renderAndVerifyPdf({ distDir: brokenDist, executablePath });

    assert.deepEqual(result.missing, [missingUrl]);
    assert.equal(result.problems.length, 1);
    assert.match(result.problems[0], /links missing from PDF:/);
    assert.ok(result.problems[0].includes(missingUrl));
  });

  test("the command still verifies the PDF when the project is opened through a linked folder", async () => {
    const project = path.join(tmpDir, "project");
    const deps = path.join(project, "node_modules");
    const link = path.join(tmpDir, "linked-project");
    fs.mkdirSync(path.join(project, "src"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "src/pdf.mjs"), path.join(project, "src/pdf.mjs"));
    fs.cpSync(distDir, path.join(project, "dist"), { recursive: true });
    try {
      fs.symlinkSync(path.join(ROOT, "node_modules"), deps, "junction");
      fs.symlinkSync(project, link, "junction");
      const { stdout } = await run(process.execPath, [path.join(link, "src/pdf.mjs")]);
      assert.match(stdout, /Verification passed/);
    } finally {
      // Remove the links themselves first, so the cleanup never reaches the real node_modules
      for (const p of [link, deps]) if (fs.lstatSync(p, { throwIfNoEntry: false })) fs.unlinkSync(p);
    }
  });
});
