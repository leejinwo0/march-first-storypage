/* 03 함성의 궤적: 구분 탭 + 경로 카드 + 평면 지도(유리 패널) + 경로 재생 */
// 데이터: 스마트서울맵 테마 11100550 경로(LineString) 7종 (콘텐츠 ID 지정), 경로 설명은 상세 API 상세내용3(COT_VALUE_03), 자료출처는 상세내용10(COT_VALUE_10) 사용
// 구분 탭(3월 1일 동부 / 3월 1일 서부 / 3월 5일): 탭별 경로 수 표시, 전환 시 첫 경로 활성화
// 경로 카드 클릭 → 활성 경로 강조(빨간 점선 흐름) + 출발/도착 마커 + 경로 범위로 이동
// 경로 7종 공통 배율: 경로별 맞춤 배율 최솟값 + 보정(PC ZOOM_UP / 모바일 ZOOM_UP_MOBILE), 기본지도는 정수 줌 표시 + 남는 배율은 지도 영역 CSS 확대·축소로 보정
// 모바일(1024px 이하): 좌상단 경로 정보 패널 · 크게 보기 버튼 숨김
// 우측 하단 보기 컨트롤: 처음 화면(현재 경로 다시 맞춤) + 확대/축소 (mapUtils.js)
// 활성 카드: 경유지 ㄹ자 타임라인(한 줄 3곳) + 경로 설명 · 자료출처(※) 펼침/접힘, 활성 카드 재클릭 시 접기/펼치기
// 경로 재생: 경로선 좌표를 따라 표시점 이동, 진행률 막대·퍼센트 연동 (경유지별 좌표 미제공 → 진행률만 표시)
// 크게 보기(PC): 지도 프레임(정보·재생 패널 포함)을 화면 전체 팝업으로 확대, 닫기 버튼·Esc·배경 클릭으로 복귀, 버튼은 아이콘 + 글자(크게 보기 / 닫기) 표시
// 지도 프레임 크기 변경 시 현재 경로 다시 맞춤 (모니터·창 크기와 관계없이 같은 화면 구성)
// 이동경로 기준 지점 10곳: 중요 지점 · 시위 장소 중 콘텐츠 ID 지정 지점을 점 + 장소명 라벨로 상시 표시 (경로 선택과 무관, 장소명 · 좌표는 API 데이터 사용)
import { fetchTimeTravelData, MAP_ENDPOINTS } from "../../services/mapService.js";
import { createStoryMap } from "../utils/mapUtils.js";
import { setStat } from "../utils/uiUtils.js";

// 경로 구성: 구분 key(탭 버튼 data-group 값과 일치) · 표시명 · 테마 콘텐츠 ID(COT_CONTS_ID, 표시 순서) / 목록 순번(RNUM)은 다른 콘텐츠 사용 여부 변경 시 바뀜 → 콘텐츠 ID 기준
const ROUTE_GROUPS = [
    // 동쪽 1대 · 동쪽 2대
    { key: "east", label: "3월 1일 · 동부", ids: ["11100550_1548917288805", "11100550_1548917960896"] },
    // 서쪽 1대 · 서쪽 2-㉠대 · 서쪽 2-㉡대
    { key: "west", label: "3월 1일 · 서부", ids: ["11100550_1548923616808", "11100550_1548920895129", "11100550_1548981139366"] },
    // 3월 5일 1대 · 2대
    { key: "0305", label: "3월 5일", ids: ["11100550_1548922225449", "11100550_1548922339688"] },
];

// 이동경로 기준 지점: 중요 지점(SUB_ID 4) · 시위 장소(SUB_ID 3) 콘텐츠 ID (『경성과 평양의 3.1운동』 이동 경로 지도 표시 지점)
const LANDMARK_IDS = [
    "11100550_1548916279022", // 독립문
    "11100550_1548916247143", // 종로네거리
    "11100550_1548915088438", // 탑골공원(파고다공원)
    "11100550_1548916467131", // 대한문 앞
    "11100550_1548916365185", // 프랑스영사관
    "11100550_1548921863549", // 동아연초회사
    "11100550_1548921956436", // 신정
    "11100550_1548980699765", // 용산 조선총독부 인쇄소
    "11100550_1548982516768", // 연희전문학교 (시위 장소)
    "11100550_start_12", // 마포 전차종점 3·1운동 만세시위지 (시위 장소)
];

// 기준 지점 라벨 글자: API 장소명에서 괄호 내용 · '3·1운동 …' 꼬리 문구 제거 (예: 탑골공원(파고다공원) → 탑골공원, 마포 전차종점 3·1운동 만세시위지 → 마포 전차종점)
const toLandmarkName = (name) =>
    String(name || "")
        .replace(/\([^)]*\)/g, "")
        .replace(/\s*3[·.]1운동.*$/, "")
        .trim();

// 경로 맞춤 최대 줌: 12 초과 시 타일 미제공 가능성 → 12 고정 (섹션2 확대 줌과 동일)
const FIT_MAX_ZOOM = 12;

// 공통 줌 보정: PC / 모바일 별도 (맞춤 배율 기준 추가 확대 단계, 0 = 가장 넓은 경로가 여백 안에 꽉 참)
const ZOOM_UP = 0;
const ZOOM_UP_MOBILE = 0;

// 재생 속도: 경로 1km당 소요 시간(ms), 최소·최대 재생 시간
const PLAY_MS_PER_KM = 2200;
const PLAY_MIN_MS = 5000;
const PLAY_MAX_MS = 14000;

// 경유지 ㄹ자 배치: 한 줄당 경유지 수 (홀수 줄 왼쪽→오른쪽, 짝수 줄 오른쪽→왼쪽)
const SNAKE_COLS = 3;

// 모바일 기준: 정보 패널 · 크게 보기 숨김, 경로 맞춤 여백 축소
const MOBILE_QUERY = window.matchMedia("(max-width: 1024px)");

// 경로선 스타일: 비활성(흐린 검정 실선) / 활성(빨간 점선, CSS route-flow 흐름 애니메이션)
const INACTIVE_STYLE = { color: "#000000", weight: 4, opacity: 0, dashArray: null };
const ACTIVE_STYLE = { color: "#ff3b2f", weight: 6, opacity: 1, dashArray: "15, 15" };

// "출발지 - 경유지 - 도착지" 문자열 → 경유지 배열
const toStops = (value) =>
    String(value || "")
        .split(/\s*[-–→]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);

// 상세 API 값 → HTML: 빈 값 · "null" 제외, 줄바꿈 유지 (경로 설명 · 자료출처 공통)
const toHtml = (value) => {
    const text = String(value || "").trim();

    return text && text !== "null" ? text.replace(/\n/g, "<br>") : "";
};

// 상세 API 호출: 테마 목록 주소와 같은 기본 주소 사용, 실패 시 null (목록 속성만 사용)
async function fetchDetail(id) {
    try {
        const baseUrl = MAP_ENDPOINTS.themeData_11100550.split("/public/")[0];
        const res = await fetch(`${baseUrl}/public/themes/contents/detail?theme_id=11100550&conts_id=${id}`);
        const data = await res.json();

        return (data && Array.isArray(data.body) && data.body[0]) || null;
    } catch (error) {
        console.error(`상세 API 호출 실패 (${id}):`, error);
        return null;
    }
}

// 번호 두 자리 표기 (1 → "01")
const pad2 = (n) => String(n).padStart(2, "0");

// 경유지 ㄹ자 타임라인 HTML: 줄 단위로 나눠 각 경유지를 grid-column으로 배치 (DOM 순서 = 경로 순서 유지)
// 연결선: 줄마다 가로선(--line-l ~ --line-r) + 줄 끝 반원 꺾임선(is-turn-right / is-turn-left)
function renderSnake(stops) {
    const center = (col) => `${(((col - 0.5) / SNAKE_COLS) * 100).toFixed(4)}%`;
    const rows = [];

    for (let i = 0; i < stops.length; i += SNAKE_COLS) rows.push(stops.slice(i, i + SNAKE_COLS));

    const last = stops.length - 1;

    return rows
        .map((row, r) => {
            const ltr = r % 2 === 0; // 왼쪽→오른쪽 진행 줄
            const isLast = r === rows.length - 1;
            const endCol = ltr ? row.length : SNAKE_COLS - row.length + 1;

            // 가로선 시작·끝: 첫 줄 시작점·마지막 줄 끝점은 경유지 점 중심, 그 외는 꺾임선과 연결되는 줄 끝(꺾임선 반지름만큼 안쪽)
            let lineL = "var(--turn-r)";
            let lineR = "var(--turn-r)";

            if (ltr && r === 0) lineL = center(1);
            if (ltr && isLast) lineR = `calc(100% - ${center(endCol)})`;
            if (!ltr && isLast) lineL = center(endCol);

            let turn = "";

            if (!isLast) turn = ltr ? " is-turn-right" : " is-turn-left";

            const items = row
                .map((name, j) => {
                    const n = r * SNAKE_COLS + j;
                    const col = ltr ? j + 1 : SNAKE_COLS - j;
                    let cls = "";
                    let tag = "";

                    if (n === 0) {
                        cls = "is-start";
                        tag = "<small>출발</small>";
                    } else if (n === last) {
                        cls = "is-end";
                        tag = "<small>도착</small>";
                    }

                    return `<li class="route-stop ${cls}" style="grid-column:${col}"><span class="route-stop-name">${name}</span>${tag}</li>`;
                })
                .join("");

            return `<ol class="route-snake-row${turn}" style="--line-l:${lineL};--line-r:${lineR}">${items}</ol>`;
        })
        .join("");
}

export async function initRoutes() {
    const list = document.getElementById("s3-list");
    const tabs = document.querySelectorAll("#s3-tabs .route-seg-btn");
    const info = document.getElementById("s3-info");
    const mapEl = document.getElementById("map-s3");
    const playBtn = document.getElementById("s3-play");
    const playPct = document.getElementById("s3-play-pct");
    const bar = document.getElementById("s3-bar");

    if (!list || !mapEl) return;

    // 평면 지도: 드래그 이동 + 우측 하단 확대/축소 버튼(정수 줌 단계)만 허용, 휠·터치·더블클릭 줌 비활성 (소수 줌 단계 기본지도 타일 미표시 방지)
    const { map, setHomeView } = createStoryMap("map-s3", {
        zoom: 11,
        mapOptions: {
            zoomSnap: 1, // 정수 줌 고정: 스마트서울맵 좌표계 소수 줌 미지원 (소수 줌 적용 시 기본지도 미표시)
            doubleClickZoom: false,
            touchZoom: false,
            boxZoom: false,
            keyboard: false,
            zoomAnimation: false,
        },
    });

    const geojson = await fetchTimeTravelData();
    // 경로 찾기: 콘텐츠 ID(GeoJSON feature id = COT_CONTS_ID) 기준
    const findFeature = (id) => geojson.features.find((f) => String(f.id) === id || String(f.properties.COT_CONTS_ID) === id);

    // 이동경로 기준 지점: 점 + 장소명 라벨 상시 표시 (클릭 불가, 경로선 · 출발/도착 표시 아래 배치), 좌표는 COT_COORD_X · Y 사용
    LANDMARK_IDS.map(findFeature)
        .filter(Boolean)
        .forEach((f) => {
            const p = f.properties;
            const lat = parseFloat(p.COT_COORD_Y);
            const lng = parseFloat(p.COT_COORD_X);

            if (!lat || !lng) return;

            L.marker([lat, lng], {
                icon: L.divIcon({ className: "route-landmark", html: `<span class="route-landmark-dot"></span><span class="route-landmark-label">${toLandmarkName(p.COT_CONTS_NAME)}</span>`, iconSize: [10, 10], iconAnchor: [5, 5] }),
                interactive: false,
                keyboard: false,
                zIndexOffset: -500,
            }).addTo(map);
        });

    // 상세 API: 경로 7종 동시 호출 (목록 API 미제공 상세내용3 · 상세내용10 보완), 경로 feature → 상세 속성
    const routeFeatures = ROUTE_GROUPS.flatMap((g) => g.ids.map(findFeature)).filter((f) => f && f.geometry.type === "LineString");
    const details = await Promise.all(routeFeatures.map((f) => fetchDetail(f.properties.COT_CONTS_ID)));
    const detailOf = (feature) => details[routeFeatures.indexOf(feature)] || {};

    // 경로 데이터: 구분·순서별 추출 + 비활성 경로선 생성 (좌표 [경도, 위도] → LatLng)
    const routes = [];

    ROUTE_GROUPS.forEach((group) => {
        let order = 0;

        group.ids.forEach((id) => {
            const feature = findFeature(id);

            if (!feature || feature.geometry.type !== "LineString") return;

            const props = Object.assign({}, feature.properties, detailOf(feature));
            const layer = L.geoJSON(feature, { style: INACTIVE_STYLE, interactive: false }).addTo(map);
            const coords = feature.geometry.coordinates.map(([x, y]) => L.latLng(y, x));

            order += 1;
            routes.push({
                id,
                group: group.key,
                groupLabel: group.label,
                order,
                title: props.COT_CONTS_NAME || "제목 없음",
                stops: toStops(props.COT_VALUE_01),
                desc: toHtml(props.COT_VALUE_03),
                source: toHtml(props.COT_VALUE_10),
                coords,
                layer,
            });
        });
    });

    // 경로 수 → 수치 띠 '3.1운동 이동경로' 갱신 / 탭별 경로 수 표시
    setStat("route", routes.length);
    ROUTE_GROUPS.forEach((g) => {
        const el = document.querySelector(`#s3-tabs [data-count="${g.key}"]`);

        if (el) el.textContent = routes.filter((r) => r.group === g.key).length;
    });

    if (routes.length === 0) {
        list.innerHTML = '<p class="status-text">경로 정보를 불러올 수 없습니다.</p>';
        return;
    }

    // 1. 경로 카드 렌더링 (구분별 묶음, 탭으로 표시 전환), 자료출처는 값이 있는 경로만 표시
    const stopsOf = (route) => (route.stops.length ? route.stops : ["출발지", "도착지"]);

    list.innerHTML = ROUTE_GROUPS.map((g) => {
        const cards = routes
            .map((route, i) => ({ route, i }))
            .filter(({ route }) => route.group === g.key)
            .map(({ route, i }) => {
                const stops = stopsOf(route);

                return `
          <article class="route-card" data-index="${i}">
            <button type="button" class="route-card-head" aria-expanded="false" aria-controls="route-card-body-${i}">
              <span class="route-num">${pad2(route.order)}</span>
              <span class="route-card-text">
                <span class="route-card-title">${route.title}</span>
                <span class="route-card-meta">경유지 ${stops.length}곳</span>
              </span>
              <span class="route-card-arrow" aria-hidden="true">›</span>
            </button>
            <div class="route-card-body" id="route-card-body-${i}">
              <div class="route-card-inner">
                <div class="route-timeline">${renderSnake(stops)}</div>
                <div class="route-card-actions">
                  <button type="button" class="route-desc-btn" aria-expanded="false">경로 설명 보기</button>
                </div>
                <p class="route-desc" hidden>${route.desc || "경로 설명이 없습니다."}</p>
                ${route.source ? `<p class="route-source" hidden>※ 자료출처<br>${route.source}</p>` : ""}
              </div>
            </div>
          </article>`;
            })
            .join("");

        return `<div class="route-group" data-group="${g.key}">${cards}</div>`;
    }).join("");

    const cards = [...list.querySelectorAll(".route-card")];
    let endpointMarkers = [];
    let currentIndex = -1;

    // 출발/도착 아이콘: 점 중심(7, 7)을 경로 좌표에 고정, 라벨은 CSS로 점 위 배치
    const pointIcon = (type, label) =>
        L.divIcon({
            className: `route-point route-point-${type}`,
            html: `<span class="route-point-dot"></span><span class="route-point-label">${label}</span>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
        });

    // 재생 표시점
    const runner = L.marker(routes[0].coords[0], {
        icon: L.divIcon({ className: "route-runner", html: '<span class="route-runner-dot"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        interactive: false,
        zIndexOffset: 1000,
    });

    // 경로 맞춤 여백: PC 상단 150px(정보 패널) / 모바일 상단 64px(정보 패널 숨김, 지도 전환 토글 영역)
    const fitPadding = () => {
        if (MOBILE_QUERY.matches) return { paddingTopLeft: [24, 64], paddingBottomRight: [24, 80] };

        return { paddingTopLeft: [60, 150], paddingBottomRight: [60, 100] };
    };

    // 경로 표시 배율 통일: 7개 경로 공통 배율 적용
    // 정수 기준 줌(BASE)에서 경로 픽셀 크기 측정 → 여백 안에 꽉 차는 배율 계산 (로그 2 = 줌 단계 차이)
    // 경로별 맞춤 값 중 최솟값 → 가장 넓은 경로가 여백 안에 꽉 차는 값, 결과 소수 줌(예: 10.8) → 정수 줌 + CSS 배율로 분리 적용
    const BASE_ZOOM = 10;
    const fitValue = (W, H) => {
        const { paddingTopLeft: tl, paddingBottomRight: br } = fitPadding();
        const availW = Math.max(1, W - tl[0] - br[0]);
        const availH = Math.max(1, H - tl[1] - br[1]);
        const fits = routes.map((r) => {
            const b = L.latLngBounds(r.coords);
            const p1 = map.project(b.getNorthWest(), BASE_ZOOM);
            const p2 = map.project(b.getSouthEast(), BASE_ZOOM);
            const w = Math.max(1, Math.abs(p2.x - p1.x));
            const h = Math.max(1, Math.abs(p2.y - p1.y));

            return BASE_ZOOM + Math.log2(Math.min(availW / w, availH / h));
        });
        const up = MOBILE_QUERY.matches ? ZOOM_UP_MOBILE : ZOOM_UP;

        return Math.min(FIT_MAX_ZOOM, Math.min(...fits) + up);
    };

    // 지도 영역 CSS 배율 적용: 확대 배율 s → 지도 요소 크기 1/s, transform scale(s) (Leaflet은 배율 적용 전 크기 기준으로 타일·좌표 계산, 화면에는 s배로 표시)
    const setMapScale = (scale) => {
        mapEl.style.setProperty("--map-scale", scale);
        mapEl.style.transformOrigin = "0 0";
        mapEl.style.transform = scale === 1 ? "" : `scale(${scale})`;
        mapEl.style.right = "auto";
        mapEl.style.bottom = "auto";
        mapEl.style.width = `${100 / scale}%`;
        mapEl.style.height = `${100 / scale}%`;
        map.invalidateSize({ animate: false });
    };

    // 경로 범위 중심 기준 배치, 상단 정보 패널·하단 재생 바 여백 차이만큼 중심 보정
    const fitRoute = (route) => {
        const frameEl = mapEl.parentElement;
        const W = frameEl.clientWidth;
        const H = frameEl.clientHeight;

        if (!W || !H) return;

        const target = fitValue(W, H);
        const zoom = Math.round(target);
        const scale = 2 ** (target - zoom);

        setMapScale(scale);

        // 여백: 화면 px → Leaflet px (배율 역산)
        const { paddingTopLeft: tl, paddingBottomRight: br } = fitPadding();
        const center = map.project(L.latLngBounds(route.coords).getCenter(), zoom);

        center.x -= (tl[0] - br[0]) / 2 / scale;
        center.y -= (tl[1] - br[1]) / 2 / scale;
        map.setView(map.unproject(center, zoom), zoom, { animate: false });
    };

    // 2. 경로 활성화
    function activate(index) {
        if (index === currentIndex) return;

        stopPlay(true);
        currentIndex = index;

        const route = routes[index];

        cards.forEach((card, i) => {
            const on = i === index;

            card.classList.toggle("is-active", on);
            card.classList.remove("is-collapsed");
            card.querySelector(".route-card-head").setAttribute("aria-expanded", String(on));
            if (!on) setDesc(card, false);
        });

        // Leaflet setStyle의 className은 최초 생성 시에만 반영 → SVG path에 classList 직접 적용
        routes.forEach((r, i) => {
            const on = i === index;

            r.layer.setStyle(on ? ACTIVE_STYLE : INACTIVE_STYLE);
            r.layer.eachLayer((l) => {
                const el = typeof l.getElement === "function" ? l.getElement() : null;

                if (el) el.classList.toggle("route-flow", on);
            });
        });
        route.layer.bringToFront();

        endpointMarkers.forEach((m) => map.removeLayer(m));
        endpointMarkers = [L.marker(route.coords[0], { icon: pointIcon("start", "출발") }).addTo(map), L.marker(route.coords[route.coords.length - 1], { icon: pointIcon("end", "도착") }).addTo(map)];

        // 유리 패널: 현재 경로 정보
        if (info) {
            info.innerHTML = `
        <p class="route-info-kicker">${route.groupLabel} · ${pad2(route.order)}</p>
        <h3 class="route-info-title">${route.title}</h3>`;
        }

        // 구분 탭 동기화
        tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.group === route.group)));
        filterByGroup(route.group);

        fitRoute(route);
    }

    // 3. 구분 탭: 해당 구분 카드만 표시
    function filterByGroup(group) {
        list.querySelectorAll(".route-group").forEach((g) => {
            g.hidden = g.dataset.group !== group;
        });
    }

    // 3-1. 경로 설명 · 자료출처 펼침/접힘
    function setDesc(card, open) {
        const btn = card.querySelector(".route-desc-btn");
        const desc = card.querySelector(".route-desc");
        const source = card.querySelector(".route-source");

        btn.setAttribute("aria-expanded", String(open));
        btn.textContent = open ? "경로 설명 접기" : "경로 설명 보기";
        desc.hidden = !open;
        if (source) source.hidden = !open;
    }

    cards.forEach((card) => {
        const index = Number(card.dataset.index);
        const head = card.querySelector(".route-card-head");

        // 활성 카드 재클릭: 경유지·설명 영역 접기/펼치기 (지도 경로 선택 유지)
        head.addEventListener("click", () => {
            if (index !== currentIndex) return activate(index);

            const collapsed = card.classList.toggle("is-collapsed");

            head.setAttribute("aria-expanded", String(!collapsed));
        });

        card.querySelector(".route-desc-btn").addEventListener("click", () => {
            setDesc(card, card.querySelector(".route-desc").hidden);
        });
    });

    tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            const first = routes.findIndex((r) => r.group === tab.dataset.group);

            if (first >= 0) activate(first);
        });
    });

    // 4. 크게 보기 팝업: 지도 프레임을 body로 이동 후 고정 배치 (상위 요소 transform 영향 회피), 원래 위치에는 같은 높이의 자리 표시 요소로 레이아웃 유지
    const frame = mapEl.closest(".routes-map");
    const expandBtn = document.getElementById("s3-expand");
    const placeholder = document.createElement("div");
    placeholder.className = "routes-map-placeholder";

    const backdrop = document.createElement("div");
    backdrop.className = "routes-map-backdrop";

    let expanded = false;

    // 크게 보기 버튼 내용: 아이콘 + 글자 (팝업 상태: ✕ 닫기 / 기본 상태: ⤢ 크게 보기)
    const renderExpandBtn = (on) => {
        if (!expandBtn) return;

        expandBtn.innerHTML = on ? '<span class="route-zoom-icon" aria-hidden="true">✕</span>닫기' : '<span class="route-zoom-icon" aria-hidden="true">⤢</span>크게 보기';
        expandBtn.setAttribute("aria-label", on ? "크게 보기 닫기" : "지도 크게 보기");
    };

    renderExpandBtn(false);

    // 처음 화면: 현재 경로 다시 맞춤
    setHomeView(() => {
        if (currentIndex >= 0) fitRoute(routes[currentIndex]);
    });

    const refitMap = () =>
        requestAnimationFrame(() => {
            map.invalidateSize({ animate: false });
            if (currentIndex >= 0) fitRoute(routes[currentIndex]);
        });

    function setExpanded(on) {
        if (!frame || on === expanded) return;

        expanded = on;

        if (on) {
            placeholder.style.height = `${frame.offsetHeight}px`;
            frame.before(placeholder);
            document.body.append(backdrop, frame);
        } else {
            placeholder.replaceWith(frame);
            backdrop.remove();
        }

        frame.classList.toggle("is-expanded", on);
        document.body.style.overflow = on ? "hidden" : "";

        renderExpandBtn(on);

        refitMap();
    }

    if (expandBtn) expandBtn.addEventListener("click", () => setExpanded(!expanded));

    // 모바일 전환 시 크게 보기 해제 (모바일은 크게 보기 버튼 미표시)
    MOBILE_QUERY.addEventListener("change", (e) => {
        if (e.matches) setExpanded(false);
    });

    backdrop.addEventListener("click", () => setExpanded(false));
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && expanded) setExpanded(false);
    });

    // 5. 경로 재생: 누적 거리 기준 위치 보간 (requestAnimationFrame)
    let playing = false;
    let rafId = 0;
    let progress = 0; // 0 ~ 1
    let lastTime = 0;
    let track = null; // { coords, cum, total, duration }

    const buildTrack = (route) => {
        const cum = [0];

        for (let i = 1; i < route.coords.length; i++) cum.push(cum[i - 1] + map.distance(route.coords[i - 1], route.coords[i]));

        const total = cum[cum.length - 1] || 1;
        const duration = Math.min(PLAY_MAX_MS, Math.max(PLAY_MIN_MS, (total / 1000) * PLAY_MS_PER_KM));

        return { coords: route.coords, cum, total, duration };
    };

    const pointAt = (t) => {
        const target = t * track.total;
        let i = 1;

        while (i < track.cum.length - 1 && track.cum[i] < target) i++;

        const seg = track.cum[i] - track.cum[i - 1] || 1;
        const r = Math.min(1, Math.max(0, (target - track.cum[i - 1]) / seg));
        const a = track.coords[i - 1];
        const b = track.coords[i];

        return L.latLng(a.lat + (b.lat - a.lat) * r, a.lng + (b.lng - a.lng) * r);
    };

    const render = () => {
        if (bar) bar.style.setProperty("--progress", `${progress * 100}%`);
        if (playPct) playPct.textContent = `${Math.round(progress * 100)}%`;
        if (track) runner.setLatLng(pointAt(progress));
    };

    const setPlayUi = (on) => {
        if (!playBtn) return;

        playBtn.classList.toggle("is-playing", on);
        playBtn.setAttribute("aria-label", on ? "일시정지" : "경로 재생");
    };

    const step = (time) => {
        if (!playing) return;

        const dt = lastTime ? time - lastTime : 0;

        lastTime = time;
        progress = Math.min(1, progress + dt / track.duration);
        render();

        if (progress >= 1) {
            playing = false;
            setPlayUi(false);
            return;
        }

        rafId = requestAnimationFrame(step);
    };

    function startPlay() {
        if (currentIndex < 0) return;

        if (!track) track = buildTrack(routes[currentIndex]);
        if (progress >= 1) progress = 0;
        if (!map.hasLayer(runner)) runner.addTo(map);

        playing = true;
        lastTime = 0;
        setPlayUi(true);
        rafId = requestAnimationFrame(step);
    }

    function stopPlay(reset = false) {
        playing = false;
        cancelAnimationFrame(rafId);

        if (reset) {
            progress = 0;
            track = null;
            if (map.hasLayer(runner)) map.removeLayer(runner);
            render();
        }

        setPlayUi(false);
    }

    if (playBtn) playBtn.addEventListener("click", () => (playing ? stopPlay() : startPlay()));

    // 진행 막대 클릭: 해당 위치로 이동
    if (bar) {
        bar.addEventListener("click", (e) => {
            if (currentIndex < 0) return;

            if (!track) track = buildTrack(routes[currentIndex]);

            const rect = bar.getBoundingClientRect();

            progress = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            if (!map.hasLayer(runner)) runner.addTo(map);
            render();
            setPlayUi(playing);
        });
    }

    // 6. 초기 표시 + 섹션 진입 시 크기 재계산 (숨김 상태 초기화 대응, 1회)
    setTimeout(() => {
        map.invalidateSize({ animate: false });
        activate(0);
    }, 300);

    new IntersectionObserver(
        (entries, observer) => {
            if (!entries.some((e) => e.isIntersecting)) return;

            observer.disconnect();
            map.invalidateSize({ animate: false });
            if (currentIndex >= 0) fitRoute(routes[currentIndex]);
        },
        { threshold: 0.1 },
    ).observe(mapEl);

    // 7. 지도 프레임 크기 변경(브라우저 창 크기 조절 등) 시 현재 경로 다시 맞춤 → 같은 화면 구성 유지 (지도 요소는 배율 적용으로 크기 변경 → 프레임 기준 감지)
    let lastSize = "";
    const frameEl = mapEl.parentElement;

    new ResizeObserver(() => {
        const size = `${frameEl.clientWidth}x${frameEl.clientHeight}`;

        if (!frameEl.clientWidth || size === lastSize) return;

        lastSize = size;
        if (currentIndex >= 0) fitRoute(routes[currentIndex]);
    }).observe(frameEl);
}