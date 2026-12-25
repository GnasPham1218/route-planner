const MAX_PLACES = 10;
const VIETNAM_BOX = "102.1,8.3,109.6,23.5";

const $ = (id) => document.getElementById(id);

// ---------- Lưu trữ ----------
const STORE = "route-state-v2";
const trackAsiaKey = window.TRACKASIA_KEY || ""; // từ config.js, do build.mjs tạo ra
function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    return {};
  }
}
const state = {
  places: [], // { id, name, address, lat, lon }
  start: null, // id của điểm xuất phát
  end: "any", // "any" | "round" | id
  mode: "motor_scooter", // "motor_scooter" | "auto"
  metric: "t",
  result: null, // { stops: [id], legs: [{ t, d }], carData }
  ...loadState(),
};

// Địa điểm đã lưu, tách riêng với lộ trình nên "Xóa tất cả" không đụng tới
const SAVED_STORE = "route-saved-places";
let saved = [];
try {
  saved = JSON.parse(localStorage.getItem(SAVED_STORE)) || [];
} catch { /* dữ liệu hỏng: bắt đầu lại với danh sách trống */ }
// "Vị trí hiện tại" luôn thay đổi nên khi lưu phải nhận diện bằng tọa độ
const savedId = (place) => (place.id === "here" ? `${place.lat}, ${place.lon}` : place.id);
const isSaved = (place) => saved.some((p) => p.id === savedId(place));

async function getJson(url, timeout = 20000) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new Error(navigator.onLine
      ? "Máy chủ bản đồ đang bận. Đợi vài giây rồi thử lại."
      : "Không có kết nối mạng.");
  }
  if (response.status === 429) throw new Error("Máy chủ bản đồ đang giới hạn lượt gọi. Đợi một phút rồi thử lại.");
  if (!response.ok) {
    throw Object.assign(new Error("Máy chủ bản đồ đang lỗi (mã " + response.status + "). Hãy thử lại sau."), { status: response.status });
  }
  return response.json();
}

// ---------- Tìm địa điểm ----------
// Nhận tọa độ "10.7725, 106.698" hoặc link Google Maps đầy đủ của một địa điểm
function parseLocation(text) {
  const plain = text.match(/^\(?\s*(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*\)?$/);
  const link = /^https?:\/\//.test(text) &&
    (text.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || text.match(/[?&](?:q|query)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i));
  const match = plain || link;
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  let name = "";
  try {
    name = decodeURIComponent((text.match(/\/place\/([^/@]+)/)?.[1] || "").replace(/\+/g, " "));
  } catch { /* link có ký tự lạ: dùng tọa độ làm tên */ }
  const coordinates = `${lat}, ${lon}`;
  return { id: coordinates, name: name || coordinates, address: name ? coordinates : "Tọa độ", lat, lon };
}

async function searchPlaces(text) {
  const params = new URLSearchParams({ q: text, limit: "15", lang: "default", bbox: VIETNAM_BOX });
  const near = state.places.at(-1);
  if (near) {
    params.set("lat", near.lat);
    params.set("lon", near.lon);
  }
  const url = "https://photon.komoot.io/api/?" + params;
  const data = await getJson(url, 4000);
  const seen = new Set();
  return data.features
    .filter((f) => f.properties.countrycode === "VN")
    // Trạm xe buýt thường trùng tên địa điểm thật nên xếp xuống cuối
    .sort((a, b) => (a.properties.osm_value === "bus_stop") - (b.properties.osm_value === "bus_stop"))
    .map(({ properties: p, geometry }) => {
      const street = [p.housenumber, p.street].filter(Boolean).join(" ");
      const name = p.name || street || p.district || p.city || "Địa điểm";
      const parts = [name === street ? "" : street, p.district, p.city || p.state];
      // Nói rõ khi kết quả không phải đúng thứ người dùng gõ
      if (p.osm_value === "bus_stop") parts.unshift("Trạm xe buýt");
      if (p.osm_value === "parking") parts.unshift("Bãi đỗ xe");
      if (/^\d/.test(text) && !p.housenumber) parts.unshift("Không thấy đúng số nhà");
      return {
        id: p.osm_type + p.osm_id,
        name,
        address: [...new Set(parts.filter(Boolean))].join(", "),
        lat: geometry.coordinates[1],
        lon: geometry.coordinates[0],
      };
    })
    .filter((p) => !seen.has(p.name + p.address) && seen.add(p.name + p.address))
    .slice(0, 6);
}

// Dùng khi bấm nút Tìm hoặc Enter. Quy định của Nominatim cấm gợi ý trong lúc gõ và
// giới hạn 1 lượt/giây, nên không được gọi hàm này theo từng phím:
// https://operations.osmfoundation.org/policies/nominatim/
async function searchSubmitted(text) {
  const params = new URLSearchParams({
    q: text, format: "jsonv2", limit: "6", countrycodes: "vn", "accept-language": "vi",
  });
  const data = await getJson("https://nominatim.openstreetmap.org/search?" + params, 10000);
  return data.map((p) => ({
    id: p.osm_type[0].toUpperCase() + p.osm_id,
    name: p.name || p.display_name.split(", ").slice(0, 2).join(" "),
    address: p.display_name,
    lat: Number(p.lat),
    lon: Number(p.lon),
  }));
}

// TrackAsia tính tiền mỗi lượt tìm (15đ, 12/2026) nên chỉ gọi khi người dùng chọn
async function searchTrackAsia(text) {
  const params = new URLSearchParams({ query: text, key: trackAsiaKey });
  const near = state.places.at(-1);
  if (near) params.set("location", near.lat + "," + near.lon);
  let data;
  try {
    data = await getJson("https://maps.track-asia.com/api/v2/place/textsearch/json?" + params, 10000);
  } catch (error) {
    if (error.status === 401) throw new Error("TrackAsia không nhận key này. Kiểm tra lại TRACKASIA_KEY.");
    if (error.status === 402 || error.status === 403) throw new Error("TrackAsia từ chối: có thể đã hết số dư hoặc key bị giới hạn tên miền.");
    throw error;
  }
  return (data.results || []).filter((p) => p.geometry?.location).slice(0, 6).map((p) => ({
    id: p.place_id || `${p.geometry.location.lat}, ${p.geometry.location.lng}`,
    name: p.name || p.formatted_address,
    address: p.formatted_address || "",
    lat: p.geometry.location.lat,
    lon: p.geometry.location.lng,
  }));
}

// ---------- Ma trận đường đi thật ----------
const cell = (t, d) => (t == null || d == null ? { t: Infinity, d: Infinity } : { t, d });

async function valhallaMatrix(places, mode) {
  const points = places.map(({ lat, lon }) => ({ lat, lon }));
  const query = { sources: points, targets: points, costing: mode, units: "kilometers" };
  const data = await getJson(
    "https://valhalla1.openstreetmap.de/sources_to_targets?json=" + encodeURIComponent(JSON.stringify(query))
  );
  return data.sources_to_targets.map((row) =>
    row.map((c) => cell(c.time, c.distance == null ? null : c.distance * 1000)));
}
async function osrmMatrix(places) {
  const points = places.map((p) => `${p.lon},${p.lat}`).join(";");
  const data = await getJson(
    `https://router.project-osrm.org/table/v1/driving/${points}?annotations=duration,distance`
  );
  return data.durations.map((row, i) => row.map((t, j) => cell(t, data.distances[i][j])));
}
// Valhalla có chế độ xe máy nhưng từ chối các điểm cách nhau quá 100-150 km.
// Khi đó, hoặc khi nó lỗi, dùng OSRM (chỉ có dữ liệu ô tô).
async function getMatrix(places, mode) {
  try {
    return { matrix: await valhallaMatrix(places, mode), carData: false };
  } catch {
    return { matrix: await osrmMatrix(places), carData: mode !== "auto" };
  }
}

// ---------- Đường đi để vẽ lên bản đồ ----------
// Trả về các đoạn đường đã nén (polyline6)
async function fetchShapes(stops, mode, carData) {
  if (!carData) {
    const query = {
      locations: stops.map(({ lat, lon }) => ({ lat, lon })),
      costing: mode, units: "kilometers", directions_type: "none",
    };
    const data = await getJson("https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(query)));
    return data.trip.legs.map((leg) => leg.shape);
  }
  const points = stops.map((p) => `${p.lon},${p.lat}`).join(";");
  const data = await getJson(
    `https://router.project-osrm.org/route/v1/driving/${points}?overview=full&geometries=polyline6`
  );
  return [data.routes[0].geometry];
}
function decodeShape(text) {
  const points = [];
  let i = 0;
  const value = [0, 0];
  while (i < text.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let bits = 0;
      let byte;
      do {
        byte = text.charCodeAt(i++) - 63;
        bits |= (byte & 31) << shift;
        shift += 5;
      } while (byte >= 32);
      value[axis] += bits & 1 ? ~(bits >> 1) : bits >> 1;
    }
    points.push([value[0] / 1e6, value[1] / 1e6]);
  }
  return points;
}

// ---------- Link Google Maps ----------
// Dùng tọa độ để Google Maps đi đúng những điểm đã tính.
// Không có origin thì Google Maps đi từ vị trí của máy, và app chỉ cho bấm Start khi đó.
const MAX_TARGETS = 10; // Google Maps nhận tối đa 9 điểm dừng và 1 điểm đến
function mapsUrl(targets, mode, origin) {
  const points = targets.map((p) => `${p.lat},${p.lon}`);
  const params = new URLSearchParams({
    api: "1",
    destination: points.at(-1),
    travelmode: mode === "auto" ? "driving" : "two-wheeler",
  });
  if (origin) params.set("origin", `${origin.lat},${origin.lon}`);
  if (points.length > 1) params.set("waypoints", points.slice(0, -1).join("|"));
  return "https://www.google.com/maps/dir/?" + params;
}

// ---------- Tiện ích giao diện ----------
const formatKm = (m) => (m / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " km";
function formatTime(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} giờ ${minutes % 60} phút` : `${minutes} phút`;
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#i-" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}
function iconButton(name, label, onclick) {
  const button = el("button", "icon-btn");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.append(icon(name));
  button.onclick = onclick;
  return button;
}
function placeText(place) {
  const box = el("div", "text");
  box.append(el("span", "name", place.name));
  if (place.address) box.append(el("span", "address", place.address));
  return box;
}
function showMessage(text, isError = false, box = "searchMessage") {
  for (const id of ["message", "searchMessage"]) $(id).textContent = "";
  $(box).textContent = text;
  $(box).classList.toggle("error", isError);
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $("toastText").textContent = text;
  $("toastUndo").onclick = () => {
    $("toast").hidden = true;
    undo();
  };
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 6000);
}

// Hỏi tên; trả về null nếu bấm Hủy
function askName(title, value = "", withKind = false) {
  $("nameTitle").textContent = title;
  $("kinds").hidden = !withKind;
  document.querySelector("input[name=kind][value=star]").checked = true;
  $("nameInput").value = value;
  $("nameDialog").returnValue = "";
  $("nameDialog").showModal();
  $("nameInput").select();
  return new Promise((resolve) => {
    $("nameDialog").onclose = () =>
      resolve($("nameDialog").returnValue === "ok" ? $("nameInput").value.trim() : null);
  });
}

// Loại địa điểm đã lưu, mỗi loại một biểu tượng và một màu (xem .kind trong style.css)
const KINDS = { home: "Nhà", work: "Công ty", food: "Ăn uống", shop: "Mua sắm", school: "Trường học", star: "Khác" };
function kindIcon(place) {
  const kind = KINDS[place.kind] ? place.kind : "star";
  const box = el("span", "kind kind-" + kind);
  box.append(icon(kind === "star" ? "star-on" : kind));
  return box;
}

// ---------- Bảng kéo ở dưới (điện thoại) ----------
const wide = matchMedia("(min-width: 768px)");
let sheet = "half"; // "peek" | "half" | "full"
function snapHeight(name) {
  const peek = $("sheetHead").offsetHeight + $("sheetFoot").offsetHeight;
  if (name === "peek") return peek;
  if (name === "full") return innerHeight - 84;
  return Math.max(peek, Math.round(innerHeight * 0.5));
}
function setSheet(name = sheet) {
  sheet = name;
  document.body.dataset.sheet = name;
  document.documentElement.style.setProperty("--sheet", (wide.matches ? 0 : snapHeight(name)) + "px");
  $("handle").setAttribute("aria-label", name === "peek" ? "Mở rộng bảng" : "Thu gọn bảng");
}
$("handle").onclick = () => setSheet(sheet === "half" ? "peek" : "half");
$("sheetHead").onpointerdown = (down) => {
  if (wide.matches || down.target.closest("#clear")) return;
  const startHeight = $("sheet").offsetHeight;
  let height = startHeight;
  let dragging = false;
  let lastY = down.clientY;
  let direction = 0;
  const move = (event) => {
    if (!dragging && Math.abs(event.clientY - down.clientY) < 6) return;
    if (!dragging) {
      dragging = true;
      $("sheetHead").setPointerCapture(down.pointerId);
      document.body.classList.add("dragging");
    }
    if (event.clientY !== lastY) direction = event.clientY < lastY ? 1 : -1;
    lastY = event.clientY;
    height = Math.min(snapHeight("full"), Math.max(snapHeight("peek"), startHeight + down.clientY - event.clientY));
    document.documentElement.style.setProperty("--sheet", height + "px");
  };
  const end = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    if (!dragging) return;
    document.body.classList.remove("dragging");
    // Bám vào nấc kế tiếp theo hướng vuốt
    const names = ["peek", "half", "full"];
    const next = direction > 0
      ? names.find((n) => snapHeight(n) >= height)
      : names.findLast((n) => snapHeight(n) <= height);
    setSheet(next || "half");
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
};
addEventListener("resize", () => {
  setSheet();
  map?.invalidateSize();
});

// ---------- Bản đồ ----------
let map;
let layer;
let baseMap;
let fitted = "";
let shapesFor = null; // lộ trình đã xin đường vẽ, để không gọi lặp lại

function setBaseMap(useTrackAsia = Boolean(trackAsiaKey)) {
  if (!map) return;
  baseMap?.remove();
  const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  if (useTrackAsia) {
    baseMap = L.tileLayer("https://tiles.track-asia.com/raster-tiles/v2/{z}/{x}/{y}.png?key={key}", {
      key: encodeURIComponent(trackAsiaKey), maxNativeZoom: 16, maxZoom: 18,
      attribution: '<a href="https://track-asia.com/">TrackAsia</a> ' + osm,
    });
    // Key sai hoặc hết lượt: quay về bản đồ OpenStreetMap
    baseMap.once("tileerror", () => setBaseMap(false));
  } else {
    baseMap = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: osm });
  }
  baseMap.addTo(map);
}
function createMap() {
  map = L.map("map", { zoomControl: false }).setView([10.776, 106.7], 12);
  L.control.zoom({ position: "topright", zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(map);
  layer = L.layerGroup().addTo(map);
  setBaseMap();
  // Nhấn giữ (điện thoại) hoặc bấm chuột phải (máy tính) để thêm điểm
  map.on("contextmenu", async ({ latlng }) => {
    if (state.places.length >= MAX_PLACES) return showMessage("Danh sách đã đủ 10 địa điểm.", true);
    const { lat, lng } = latlng.wrap();
    const id = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    addPlace({ id, name: id, address: "Điểm ghim trên bản đồ", lat: Number(lat.toFixed(6)), lon: Number(lng.toFixed(6)) });
  });
}
function fitMap() {
  const points = state.places.map((p) => [p.lat, p.lon]);
  if (!points.length) return;
  const bottom = wide.matches ? 40 : snapHeight(sheet === "full" ? "half" : sheet) + 30;
  map.fitBounds(points, {
    paddingTopLeft: [wide.matches ? 460 : 36, wide.matches ? (saved.length ? 90 : 40) : (saved.length ? 150 : 100)],
    paddingBottomRight: [wide.matches ? 60 : 36, bottom],
    maxZoom: 16,
  });
}
function renderMap() {
  if (!window.L) return;
  if (!map) createMap();
  const { places, result } = state;
  layer.clearLayers();
  for (const shape of result?.shapes || []) {
    const line = decodeShape(shape);
    L.polyline(line, { color: "#fff", weight: 9, opacity: .9, interactive: false }).addTo(layer);
    L.polyline(line, { color: "#1a5fd0", weight: 5, interactive: false }).addTo(layer);
  }
  for (const place of places) {
    const marker = L.divIcon({
      className: "pin" + (place.id === state.start ? " pin-start" : ""),
      html: result ? String(result.stops.indexOf(place.id) + 1) : "", iconSize: [30, 30],
    });
    L.marker([place.lat, place.lon], { icon: marker, title: place.name, alt: place.name })
      .bindPopup(placeText(place)).addTo(layer);
  }
  const view = places.map((p) => p.lat + "," + p.lon).join("|") + (result ? "+" : "");
  if (view !== fitted) {
    fitted = view;
    fitMap();
  }

  $("mapNote").textContent = "";
  if (!result || result.shapes) return;
  $("mapNote").textContent = shapesFor === result ? "Chưa vẽ được đường đi trên bản đồ. Thứ tự vẫn đúng." : "Đang vẽ đường đi...";
  if (shapesFor === result) return;
  shapesFor = result;
  const stops = result.stops.map((id) => places.find((p) => p.id === id));
  fetchShapes(stops, state.mode, result.carData)
    .then((shapes) => { result.shapes = shapes; })
    .catch(() => {})
    .finally(() => { if (state.result === result) render(); });
}

// ---------- Hiển thị ----------
function stopRow(place, index, stops) {
  const { result } = state;
  const returning = result && index > 0 && place.id === state.start;
  const li = el("li", "stop" + (place.id === state.start ? " is-start" : ""));
  li.append(el("span", "badge", result ? String(index + 1) : ""));
  const text = placeText(place);
  if (returning) text.firstChild.textContent = "Quay về " + place.name;
  else if (place.id === state.start) text.append(el("span", "tag", "Điểm xuất phát"));
  const leg = result?.legs[index];
  if (leg && index < stops.length - 1) text.append(el("span", "leg", `${formatTime(leg.t)}, ${formatKm(leg.d)}`));
  li.append(text);
  if (returning) return li;

  const on = isSaved(place);
  const star = iconButton(on ? "star-on" : "star", on ? "Bỏ lưu " + place.name : "Lưu " + place.name,
    () => (isSaved(place) ? removeSaved(savedId(place)) : savePlace(place)));
  star.classList.toggle("on", on);
  li.append(star, iconButton("close", "Xóa " + place.name, () => {
    const before = snapshot();
    change({ places: state.places.filter((p) => p.id !== place.id) });
    toast(`Đã xóa ${place.name}`, () => restore(before));
  }));
  return li;
}
function savedChip(place) {
  const used = state.places.some((p) => p.id === place.id);
  const chip = el("button", "chip" + (used ? " used" : ""));
  chip.type = "button";
  chip.setAttribute("aria-label", used ? `Xem ${place.name} trên bản đồ, đã có trong lộ trình` : `Thêm ${place.name} vào lộ trình`);
  chip.append(kindIcon(place), el("span", "chip-name", place.name));
  if (used) chip.append(icon("check"));
  chip.onclick = () => {
    if (used) map?.flyTo([place.lat, place.lon], 15);
    else if (state.places.length >= MAX_PLACES) showMessage("Danh sách đã đủ 10 địa điểm.", true);
    else addPlace({ ...place });
  };
  return chip;
}
function savedRow(place) {
  const li = el("li", "stop");
  const used = state.places.some((p) => p.id === place.id);
  const add = el("button", "add", used ? "Đã thêm" : "Thêm");
  add.type = "button";
  add.disabled = used || state.places.length >= MAX_PLACES;
  add.setAttribute("aria-label", (used ? "Đã thêm " : "Thêm ") + place.name);
  add.onclick = () => addPlace({ ...place });
  li.append(kindIcon(place), placeText(place), add, iconButton("close", "Bỏ lưu " + place.name, () => removeSaved(place.id)));
  return li;
}

function render() {
  const { places, result } = state;
  const byId = new Map(places.map((p) => [p.id, p]));
  if (!byId.has(state.start)) state.start = places[0]?.id ?? null;
  if (!["any", "round"].includes(state.end) && (!byId.has(state.end) || state.end === state.start)) state.end = "any";
  localStorage.setItem(STORE, JSON.stringify(state));
  const full = places.length >= MAX_PLACES;
  document.body.classList.toggle("has-result", Boolean(result));

  // Đầu bảng
  const sum = (key) => result.legs.reduce((total, leg) => total + leg[key], 0);
  $("title").textContent = result ? formatTime(sum("t")) : places.length ? `${places.length} địa điểm` : "Tối ưu lộ trình";
  $("subtitle").textContent = result
    ? `${formatKm(sum("d"))}, ${places.length} địa điểm`
    : places.length ? `Thêm được tối đa ${MAX_PLACES} địa điểm` : "Thêm từ 2 đến 10 địa điểm để bắt đầu";
  $("clear").hidden = !places.length;

  // Danh sách điểm: theo thứ tự nhập, hoặc theo lộ trình khi đã sắp xếp
  const stops = result ? result.stops.map((id) => byId.get(id)) : places;
  $("empty").hidden = places.length > 0;
  $("stops").replaceChildren(...stops.map(stopRow));

  // Tùy chọn
  $("options").hidden = !places.length;
  $("start").replaceChildren(...places.map((p) => new Option(p.name, p.id)));
  $("start").value = state.start ?? "";
  $("end").replaceChildren(
    new Option("Đâu cũng được", "any"),
    new Option("Quay về điểm xuất phát", "round"),
    ...places.filter((p) => p.id !== state.start).map((p) => new Option(p.name, p.id))
  );
  $("end").value = state.end;
  for (const name of ["mode", "metric"]) {
    for (const input of document.getElementsByName(name)) input.checked = input.value === state[name];
  }

  $("savedBox").hidden = !saved.length;
  $("chips").hidden = !saved.length;
  $("chips").replaceChildren(...saved.map(savedChip));
  $("saved").replaceChildren(...saved.map(savedRow));

  $("search").disabled = full;
  $("find").disabled = full;
  $("search").placeholder = full ? "Đã đủ 10 địa điểm" : "Tìm địa điểm";
  $("optimize").disabled = places.length < 2;
  $("optimize").hidden = Boolean(result);
  $("go").hidden = !result;
  $("tripInfo").hidden = !result;

  if (result) {
    $("carNote").hidden = !result.carData;
    // Đi từ vị trí của máy: nếu điểm xuất phát là chỗ khác thì phải ghé đó trước
    const atStart = state.start === "here";
    const targets = atStart ? stops.slice(1) : stops;
    $("directions").href = mapsUrl(targets.slice(0, MAX_TARGETS), state.mode);
    $("preview").href = mapsUrl(stops.slice(1), state.mode, stops[0]);
    $("startNote").textContent = atStart
      ? "Bật định vị trên điện thoại trước khi bấm Bắt đầu đi."
      : `Google Maps sẽ dẫn bạn từ chỗ đang đứng tới ${stops[0].name} trước, rồi đi theo thứ tự. Nhớ bật định vị.`;
    // 10 địa điểm và quay về là 11 điểm: phần dư mở bằng link riêng
    const rest = targets.slice(MAX_TARGETS);
    $("returnLink").hidden = !rest.length;
    if (rest.length) $("returnLink").href = mapsUrl(rest, state.mode);
    // Trình duyệt điện thoại chỉ nhận 3 điểm dừng và 1 điểm đến mỗi lần
    const legLinks = [];
    for (let i = 0; i < targets.length; i += 4) {
      const part = targets.slice(i, i + 4);
      const first = i + 1 + (atStart ? 1 : 0);
      const last = first + part.length - 1;
      const link = el("a", "", `Chặng ${legLinks.length + 1}: ` + (first === last ? `tới điểm ${first}` : `tới các điểm ${first} đến ${last}`));
      link.href = mapsUrl(part, state.mode);
      link.target = "_blank";
      link.rel = "noopener";
      legLinks.push(link);
    }
    $("legs").replaceChildren(...legLinks);
    $("legsBox").hidden = legLinks.length < 2;
  }
  setSheet();
  renderMap();
}

// Mọi thay đổi đầu vào đều làm lộ trình cũ hết đúng
function change(patch) {
  Object.assign(state, patch, { result: null });
  showMessage("");
  render();
}
const snapshot = () => ({ places: state.places, start: state.start, end: state.end, result: state.result });
function restore(before) {
  Object.assign(state, before);
  render();
}

// ---------- Địa điểm đã lưu ----------
function storeSaved() {
  localStorage.setItem(SAVED_STORE, JSON.stringify(saved));
  render();
}
async function savePlace(place) {
  const here = place.id === "here";
  const typed = await askName("Lưu địa điểm", here ? "" : place.name, true);
  if (typed === null) return;
  const kind = document.querySelector("input[name=kind]:checked").value;
  const name = typed || (kind === "star" ? "" : KINDS[kind]);
  const id = savedId(place);
  const item = { ...place, id, kind, name: name || (here ? id : place.name), address: here ? id : place.address };
  saved = [...saved, item].sort((a, b) => a.name.localeCompare(b.name, "vi"));
  if (!here) place.name = item.name;
  storeSaved();
}
function removeSaved(id) {
  const before = saved;
  const place = saved.find((p) => p.id === id);
  saved = saved.filter((p) => p.id !== id);
  storeSaved();
  toast(`Đã bỏ lưu ${place.name}`, () => {
    saved = before;
    storeSaved();
  });
}

// ---------- Ô tìm kiếm ----------
let suggestions = [];
let active = -1;
let timer;
let searchId = 0;
let suggestOffUntil = 0;

// Các mục đặc biệt trong danh sách: tìm lại bằng TrackAsia, lấy vị trí hiện tại
const paidOption = (text) => ({
  icon: "search", name: "Tìm bằng TrackAsia", address: `Tìm lại "${text}", tốn khoảng 15đ trong số dư`,
  run: () => runSearch(text, searchTrackAsia),
});
const hereOption = () => ({
  icon: "locate", name: state.places.some((p) => p.id === "here") ? "Cập nhật vị trí hiện tại" : "Vị trí hiện tại",
  run: () => { leaveSearch(); locate(); },
});

function closeSuggestions() {
  clearTimeout(timer);
  searchId++;
  suggestions = [];
  renderSuggestions();
}
function leaveSearch() {
  $("search").value = "";
  $("wipe").hidden = true;
  closeSuggestions();
  $("search").blur();
}
function renderSuggestions() {
  const open = suggestions.length > 0;
  $("searchBox").classList.toggle("open", open);
  $("suggestions").hidden = !open;
  $("search").setAttribute("aria-expanded", open);
  $("suggestions").replaceChildren(...suggestions.map((item, i) => {
    const li = el("li");
    li.id = "option-" + i;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", i === active);
    const mine = !item.run && saved.find((p) => p.id === item.id);
    li.append(mine ? kindIcon(mine) : icon(item.icon || "pin"), placeText(item));
    li.onmousedown = (event) => event.preventDefault(); // giữ con trỏ trong ô nhập
    li.onclick = () => choose(item);
    return li;
  }));
  if (open && active >= 0) {
    $("search").setAttribute("aria-activedescendant", "option-" + active);
    $("option-" + active).scrollIntoView({ block: "nearest" });
  } else $("search").removeAttribute("aria-activedescendant");
}
function choose(item) {
  if (item.run) item.run();
  else addPlace(item);
}
async function addPlace(place) {
  leaveSearch();
  if (state.places.some((p) => p.id === place.id)) return showMessage("Địa điểm này đã có trong danh sách.", true);
  if (state.places.length >= MAX_PLACES) return;
  if (place.name === place.id) {
    const name = await askName("Đặt tên cho điểm này");
    if (name === null) return;
    if (name) place = { ...place, name, address: place.id };
  }
  change({ places: [...state.places, place] });
}
// Địa điểm đã lưu khớp với chữ đang gõ, không phân biệt dấu
const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
function matchSaved(text) {
  return saved.filter((p) => plain(p.name + " " + p.address).includes(plain(text)) &&
    !state.places.some((q) => q.id === p.id));
}
function showFound(found, text, offerPaid = true) {
  const mine = matchSaved(text);
  suggestions = [...mine, ...found.filter((p) => !mine.some((q) => q.id === p.id))];
  if (offerPaid && trackAsiaKey) suggestions.push(paidOption(text));
  active = suggestions.length ? 0 : -1;
  renderSuggestions();
  showMessage("");
}
// Ô trống: gợi ý vị trí hiện tại và các địa điểm đã lưu
function showQuickPicks() {
  const unused = saved.filter((p) => !state.places.some((q) => q.id === p.id));
  suggestions = [hereOption(), ...unused];
  active = -1;
  renderSuggestions();
}

$("search").onfocus = () => {
  if (!$("search").value.trim()) showQuickPicks();
};
$("search").oninput = () => {
  closeSuggestions();
  showMessage("");
  const text = $("search").value.trim();
  $("wipe").hidden = !text;
  if (!text) return showQuickPicks();
  const mine = matchSaved(text);
  if (mine.length) {
    suggestions = mine;
    active = 0;
    renderSuggestions();
  }
  if (text.length < 3) return;
  const pasted = parseLocation(text);
  if (pasted) {
    suggestions = [pasted];
    active = 0;
    return renderSuggestions();
  }
  if (/^https?:\/\//.test(text)) {
    return showMessage("Không đọc được vị trí từ link này. Trong Google Maps, hãy sao chép tọa độ của địa điểm rồi dán vào đây.", true);
  }
  if (Date.now() < suggestOffUntil) return showMessage("Gõ xong, bấm nút tìm.");
  const id = searchId;
  timer = setTimeout(async () => {
    showMessage("Đang tìm gợi ý...");
    try {
      const found = await searchPlaces(text);
      if (id !== searchId) return;
      showFound(found, text);
      if (!found.length) showMessage("Chưa có gợi ý. Bấm nút tìm để tìm kỹ hơn.");
    } catch {
      // Máy chủ gợi ý lỗi: nghỉ 5 phút, trong lúc đó dùng nút tìm
      suggestOffUntil = Date.now() + 5 * 60 * 1000;
      if (id === searchId) showMessage("Chưa lấy được gợi ý. Bấm nút tìm.");
    }
  }, 600);
};
$("wipe").onclick = () => {
  $("search").value = "";
  $("search").focus();
  $("search").oninput();
};
$("searchForm").onsubmit = (event) => {
  event.preventDefault();
  const text = $("search").value.trim();
  if ($("find").disabled) return;
  if (!text) return $("search").focus();
  if (text.length < 3) return showMessage("Hãy nhập ít nhất 3 ký tự.", true);
  if (parseLocation(text) || /^https?:\/\//.test(text)) return $("search").oninput();
  runSearch(text, searchSubmitted);
};
async function runSearch(text, search) {
  closeSuggestions();
  if (matchMedia("(pointer: coarse)").matches) $("search").blur(); // ẩn bàn phím để thấy kết quả
  const id = searchId;
  $("find").disabled = true;
  showMessage("Đang tìm...");
  try {
    const found = await search(text);
    if (id !== searchId) return;
    showFound(found, text, search !== searchTrackAsia);
    if (!found.length) showMessage("Không tìm thấy. Thử tên ngắn hơn, hoặc nhấn giữ trên bản đồ để thêm điểm.", true);
  } catch (error) {
    if (id !== searchId) return;
    if (search !== searchTrackAsia) showFound([], text);
    showMessage(error.message, true);
  } finally {
    setTimeout(() => { $("find").disabled = state.places.length >= MAX_PLACES; }, 1000);
  }
}
$("search").onkeydown = (event) => {
  if (event.key === "Escape") return closeSuggestions();
  if (!suggestions.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    active = active < 0 && step < 0 ? suggestions.length - 1 : (active + step + suggestions.length) % suggestions.length;
    renderSuggestions();
  } else if (event.key === "Enter" && active >= 0 && !event.isComposing) {
    event.preventDefault();
    choose(suggestions[active]);
  }
};
// Bấm ra ngoài hoặc chuyển tiêu điểm đi nơi khác thì đóng danh sách
document.addEventListener("pointerdown", (event) => {
  if (suggestions.length && !event.target.closest("#searchBox")) {
    closeSuggestions();
    $("search").blur();
  }
}, true);
$("searchBox").addEventListener("focusout", (event) => {
  if (event.relatedTarget && !$("searchBox").contains(event.relatedTarget)) closeSuggestions();
});

// ---------- Vị trí hiện tại ----------
function locate() {
  if (!navigator.geolocation) return showMessage("Trình duyệt này không hỗ trợ lấy vị trí.", true);
  $("locate").disabled = true;
  showMessage("Đang lấy vị trí...");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $("locate").disabled = false;
      const others = state.places.filter((p) => p.id !== "here");
      if (others.length >= MAX_PLACES) return showMessage("Danh sách đã đủ 10 địa điểm.", true);
      const time = new Date().toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
      const place = {
        id: "here",
        name: "Vị trí hiện tại",
        address: `Lấy lúc ${time}, sai số khoảng ${Math.round(coords.accuracy).toLocaleString("vi-VN")} m`,
        lat: Number(coords.latitude.toFixed(6)),
        lon: Number(coords.longitude.toFixed(6)),
      };
      change({ places: [place, ...others], start: "here" });
      if (coords.accuracy > 500) showMessage("Vị trí này chưa chính xác. Máy tính thường không có GPS, nên dùng điện thoại.", true);
    },
    (error) => {
      $("locate").disabled = false;
      showMessage(
        error.code === error.PERMISSION_DENIED
          ? "Trang chưa được phép xem vị trí. Hãy bật quyền Vị trí cho trang này trong trình duyệt."
          : "Không lấy được vị trí. Hãy bật định vị trên máy rồi thử lại.",
        true
      );
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}
$("locate").onclick = locate;

// ---------- Nút bấm ----------
$("clear").onclick = () => {
  const before = snapshot();
  change({ places: [], start: null, end: "any" });
  toast("Đã xóa lộ trình", () => restore(before));
};
for (const field of ["start", "end"]) $(field).onchange = () => change({ [field]: $(field).value });
for (const name of ["mode", "metric"]) {
  for (const input of document.getElementsByName(name)) input.onchange = () => change({ [name]: input.value });
}

$("optimize").onclick = async () => {
  $("main").inert = true;
  $("optimize").textContent = "Đang tính...";
  showMessage("", false, "message");
  try {
    const ids = state.places.map((p) => p.id);
    const { matrix, carData } = await getMatrix(state.places, state.mode);
    const end = ["any", "round"].includes(state.end) ? state.end : ids.indexOf(state.end);
    const order = solveRoute(
      matrix.map((row) => row.map((c) => c[state.metric])),
      ids.indexOf(state.start),
      end === "any" ? null : end
    );
    if (!order) throw new Error("Không có đường đi nối hết các điểm này bằng phương tiện đã chọn.");
    state.result = {
      stops: order.map((i) => ids[i]),
      legs: order.slice(1).map((to, i) => matrix[order[i]][to]),
      carData,
    };
    if (sheet === "full") sheet = "half";
    $("sheetBody").scrollTop = 0;
  } catch (error) {
    state.result = null;
    showMessage(error.message, true, "message");
  } finally {
    $("main").inert = false;
    $("optimize").textContent = "Sắp xếp lộ trình";
    render();
  }
};

wide.onchange = () => render();
render();
$("sheetBody").scrollTop = 0;
