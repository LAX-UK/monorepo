import assert from "node:assert/strict";
import test from "node:test";
import {
  foreignSources,
  imageProblems,
  imageRequestsInReport,
  imageRouteUrlsInHtml,
  imageSourcesInHtml,
  sourceHost,
} from "./page-images.mjs";

const fixture = "https://test.lax.bid:8443/demo/home-lighthouse/fixture-a.jpg";
const unsplash = "https://images.unsplash.com/photo-1?w=800";
const route = (url, w = 640) => `/_next/image?url=${encodeURIComponent(url)}&amp;w=${w}&amp;q=75`;

test("picture sources are read from the image route and from plain absolute srcs", () => {
  const html = `<img src="${route(fixture)}" srcset="${route(fixture, 1920)} 1920w">
    <img src="${unsplash}"><img src="/logo.svg">`;
  assert.deepEqual(imageSourcesInHtml(html).sort(), [fixture, unsplash].sort());
});

test("only the fixtures and the web app's own files count as local", () => {
  assert.deepEqual(foreignSources([fixture, "/logo.svg", unsplash, "//cdn.example.com/x.jpg"]), [
    unsplash,
    "//cdn.example.com/x.jpg",
  ]);
  assert.equal(sourceHost(unsplash), "images.unsplash.com");
  assert.equal(sourceHost(fixture), "test.lax.bid:8443");
});

const lhr = (items) => ({ audits: { "network-requests": { details: { items } } } });
const req = (source, statusCode = 200) => ({
  url: `http://localhost:3000/_next/image?url=${encodeURIComponent(source)}&w=640&q=75`,
  statusCode,
});

test("a report whose pictures all load from the fixtures is clean", () => {
  const report = lhr([req(fixture), { url: "http://localhost:3000/", statusCode: 200 }]);
  assert.deepEqual(imageRequestsInReport(report), [
    { source: fixture, host: "test.lax.bid:8443", statusCode: 200 },
  ]);
  assert.deepEqual(imageProblems([report]), []);
});

test("a remote picture, a failed picture and no pictures are each a problem", () => {
  assert.deepEqual(imageProblems([lhr([req(fixture), req(unsplash)])]), [
    "pictures loaded from images.unsplash.com",
  ]);
  assert.deepEqual(imageProblems([lhr([req(fixture, 400)])]), [
    "1 picture request(s) failed (HTTP 400)",
  ]);
  assert.deepEqual(imageProblems([lhr([])]), ["no picture was loaded"]);
});

test("image-route URLs are unescaped from attributes and from the inline React payload", () => {
  const encoded = encodeURIComponent(fixture);
  const html = `<img src="/_next/image?url=${encoded}&amp;w=640&amp;q=75">
    <script>self.__next_f.push([1,"{\\"src\\":\\"/_next/image?url=${encoded}\\u0026w=256\\u0026q=75\\"}"])</script>`;
  assert.deepEqual(imageRouteUrlsInHtml(html), [
    `/_next/image?url=${encoded}&w=640&q=75`,
    `/_next/image?url=${encoded}&w=256&q=75`,
  ]);
  assert.deepEqual(imageSourcesInHtml(html), [fixture]);
});
