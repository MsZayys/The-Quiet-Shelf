// Homepage shelves — READ-ONLY use of the existing "novels" collection.
// Uses the same firebase.js exports as novels.js. Writes nothing.
import { db, collection, getDocs } from "./firebase.js";
import { ratingAverage } from "./utils.js";

const $ = (id) => document.getElementById(id);

function cover(n) {
  const wrap = document.createElement("div");
  wrap.className = "shelf-cover";
  const img = document.createElement("img");
  img.src = n.cover || "";
  img.alt = n.title ? n.title + " cover" : "Novel cover";
  img.loading = "lazy";
  img.onerror = () => { img.style.display = "none"; };
  wrap.appendChild(img);
  return wrap;
}

function card(n) {
  const a = document.createElement("a");
  a.className = "shelf-card";
  a.href = "read.html?id=" + encodeURIComponent(n.id);
  a.appendChild(cover(n));
  const h = document.createElement("h3");
  h.textContent = n.title || "Untitled";
  const s = document.createElement("small");
  s.textContent = n.genre || "";
  a.append(h, s);
  return a;
}

function chip(text) {
  const s = document.createElement("span");
  s.textContent = text;
  return s;
}

function spotlight(n) {
  const box = $("featuredNovel");
  box.innerHTML = "";
  const left = cover(n);
  const right = document.createElement("div");
  const g = document.createElement("span");
  g.className = "genre";
  g.textContent = n.genre || "Story";
  const h = document.createElement("h3");
  h.textContent = n.title || "Untitled";
  const p = document.createElement("p");
  p.textContent = n.description || "";
  const chips = document.createElement("div");
  chips.className = "chips";
  chips.style.marginTop = "18px";
  if (n.chapters) chips.appendChild(chip(n.chapters + " chapters"));
  if (n.status) chips.appendChild(chip(n.status));
  if (ratingAverage(n) > 0) chips.appendChild(chip("Rated " + ratingAverage(n).toFixed(1)));
  const a = document.createElement("a");
  a.className = "read-btn";
  a.href = "read.html?id=" + encodeURIComponent(n.id);
  a.textContent = "Start reading";
  right.append(g, h, p, chips, a);
  box.append(left, right);
}

function fill(rowId, sectionId, list) {
  const row = $(rowId), sec = $(sectionId);
  if (!row || !sec || !list.length) return;
  list.forEach((n) => row.appendChild(card(n)));
  sec.hidden = false;
}

async function start() {
  try {
    const snap = await getDocs(collection(db, "novels"));
    const all = [];
    snap.forEach((d) => all.push({ id: d.id, ...d.data() }));
    if (!all.length) return;

    const byRating = [...all].sort((a, b) => ratingAverage(b) - ratingAverage(a) || (Number(b.reads) || 0) - (Number(a.reads) || 0));
    const byReads = [...all].sort((a, b) => (Number(b.reads) || 0) - (Number(a.reads) || 0));

    spotlight(byRating[0]);
    $("featuredSection").hidden = false;
    fill("trendingRow", "trendingSection", byReads.slice(0, 10));
    // The novels collection has no "created" timestamp, so "new" is the most recent entries in collection order.
    fill("recentRow", "recentSection", [...all].reverse().slice(0, 10));
    window.dispatchEvent(new Event("quiet-shelf:content"));
  } catch (err) {
    console.error("Home shelves could not load:", err);
  }
}

start();
