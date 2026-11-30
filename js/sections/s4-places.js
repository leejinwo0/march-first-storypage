/* 04 역사의 현장: 좌측 범례 패널(필터 카드 + 2열 목록) | 우측 지도 */
// 데이터: 스마트서울맵 테마 11100550, COT_THEME_SUB_ID '4' 중요 지점 / '3' 시위 장소
// 중요 지점 · 시위 장소 상세: 상세 API 동시 호출 후 목록 속성과 병합, 상세 항목(기본정보 · 관련정보 · 참고 문헌 등) 있는 장소는 '더보기'에 항목별 표시 / 없는 장소는 기존 설명 표시
// 섹션 진입 시 마커 120ms 간격 순차 표시
// 마커: 중요 지점 빨간색 · 시위 장소 노란색, 선택 장소만 파란색 (선택 해제 시 분류 색상 복귀)
// 필터 카드: 레이어 ON/OFF / 목록·마커 클릭: 확대 + 팝업, 재클릭 시 전체 보기 복귀
// 범례 목록: 중요 지점(좌) · 시위 장소(우) 2열 분리, 장소명 가나다순 정렬, 필터 OFF 시 해당 열 흐리게 표시, 선택 항목은 목록 열 내부만 스크롤
// 마커 호버: 장소명 툴팁 표시
// 옛지도(경성대지도) 전환 시 일반지도와 동일 줌 유지, 장소 확대 줌만 1단계 축소
// 팝업: 우측 상단 X 클릭 시 팝업만 닫힘(확대·선택 유지), 지도 클릭 시 유지, 설명은 '더보기' 클릭 시 펼침
// 확대 상태: 호버 툴팁 미표시, 선택 장소 재클릭 시 팝업 표시 중이면 전체 보기 / 닫힌 상태면 팝업 재표시
// 우측 하단 보기 컨트롤: 전체 보기(선택 해제 + 전체 범위 복귀) + 확대/축소 (mapUtils.js)
// 모바일(1024px 이하): 팝업에 분류·장소명·더보기만 표시, 더보기 클릭 시 하단 시트로 상세(주소·설명·스마트서울맵) 표시
// 지도 이동: 줌 변경 시 애니메이션 미사용 (스마트서울맵 타일 다단계 줌 애니메이션 중 검은 화면 발생), 같은 줌 이동만 애니메이션 적용
// 장소 선택 줌: 선택 장소가 있는 상태면 현재 줌 유지(확대·축소 공통) + 중심만 이동, 선택 장소 없는 상태(전체 보기)면 확대 줌 이상으로 이동
import { fetchTimeTravelData, MAP_ENDPOINTS } from "../../services/mapService.js";
import { createStoryMap } from "../utils/mapUtils.js";
import { setStat, openSheet } from "../utils/uiUtils.js";

// 장소 분류: 테마 하위 분류 ID · 표시명 · 마커 클래스 · 상세 API 호출 여부
const CATEGORY = {
    hub: { subId: "4", label: "중요 지점", markerClass: "place-pin place-pin-hub", detail: true },
    site: { subId: "3", label: "시위 장소", markerClass: "place-pin place-pin-site", detail: true },
};
// 상세 항목 번호 범위 (COT_NAME_xx · COT_VALUE_xx), 16~20번은 사진 설명
const DETAIL_FIELD_MAX = 15;
// 기존 설명 항목 (03 관련내용): 이 항목만 있는 장소는 기존 설명 방식 표시
const DESC_FIELD = "03";

// 장소 클릭 시 확대 줌: PC 10 / 모바일 7 (작은 지도 → 주변 범위 함께 표시)
const MOBILE_QUERY = window.matchMedia("(max-width: 1024px)");
const FOCUS_ZOOM = 10;
const FOCUS_ZOOM_MOBILE = 7;
const HISTORICAL_FOCUS_OFFSET = 1; // 옛지도 표시 중 장소 확대 줌 축소 단계

// 전체 보기: 최대 줌 · 균등 여백 (범례 패널이 지도 밖에 위치)
const FIT_MAX_ZOOM = 11;
const FIT_PADDING = [40, 40];

// API 텍스트 값 정리: 빈 값 · "null" 제외, 앞뒤 공백 · 따옴표 제거
const clean = (value) => {
    const text = String(value || "")
        .trim()
        .replace(/^"|"$/g, "");

    return text === "null" ? "" : text;
};

// 줄 단위 배열: 줄바꿈(\n) 기준 분리, 빈 줄 제외
const toLines = (value) =>
    clean(value)
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

// 목록 항목 HTML: 앞 "- " 제거, "항목명: 내용" 형태면 항목명 강조
const listHtml = (lines) =>
    lines
        .map((line) => line.replace(/^-\s*/, ""))
        .map((line) => {
            const match = line.match(/^([^:]{1,15}):\s*(.*)$/);

            return match ? `<li><b class="place-key">${match[1]}</b>${match[2] || "-"}</li>` : `<li>${line}</li>`;
        })
        .join("");

// 상세 항목 본문: 모든 줄이 "- "로 시작하면 목록, 그 외 문단(줄바꿈 유지)
const fieldBodyHtml = (lines) => (lines.every((line) => line.startsWith("-")) ? `<ul class="place-info">${listHtml(lines)}</ul>` : `<p class="place-body">${lines.join("<br>")}</p>`);

// 상세 항목 목록: COT_NAME_01~15 항목명 + COT_VALUE 내용 (항목명 · 내용 모두 있는 항목만, 번호순)
function parseFields(props) {
    const fields = [];

    for (let i = 1; i <= DETAIL_FIELD_MAX; i++) {
        const no = String(i).padStart(2, "0");
        const label = clean(props[`COT_NAME_${no}`]);
        const lines = toLines(props[`COT_VALUE_${no}`]);

        if (label && lines.length) fields.push({ no, label, lines });
    }

    return fields;
}

// 설명 HTML: 관련내용 외 상세 항목 있으면 항목별 표시, 없으면 기존 설명(관련내용 → 기본정보 순)
function buildDesc(props) {
    const fields = parseFields(props);

    if (fields.some((f) => f.no !== DESC_FIELD)) {
        return { rich: true, html: fields.map((f) => `<section class="place-sec"><h4 class="place-sec-title">${f.label}</h4>${fieldBodyHtml(f.lines)}</section>`).join("") };
    }

    return { rich: false, html: (props.COT_VALUE_03 || props.COT_VALUE_01 || "상세 설명이 없습니다.").replace(/\n/g, "<br>") };
}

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

// 팝업 내용 DOM 생성: 좌측 분류 배지 · 장소명 · 주소 / 우측 [스마트서울맵]·[더보기] 세로 배치 → 설명(접힘)
function createPopupContent(place, mapLink) {
    const el = document.createElement("div");

    el.className = "story-popup-inner";
    el.innerHTML = `
    <div class="popup-head">
      <div class="popup-head-text">
        <span class="popup-badge popup-badge-${place.key}">${CATEGORY[place.key].label}</span>
        <h3>${place.name}</h3>
        <p class="popup-addr">${place.address}</p>
      </div>
      <div class="popup-actions">
        <a class="line-btn line-btn-red" href="${mapLink}" target="_blank" rel="noopener noreferrer">스마트서울맵</a>
        <button type="button" class="line-btn line-btn-gold popup-more-btn" aria-expanded="false">더보기</button>
      </div>
    </div>
    <div class="popup-desc${place.rich ? " is-rich" : ""}" hidden>${place.desc}</div>`;

    return el;
}

// 모바일 상세 시트 내용: 분류 배지 · 장소명 · 주소 · 설명 · 스마트서울맵
function createSheetContent(place, mapLink) {
    return `
    <article class="place-sheet">
      <span class="popup-badge popup-badge-${place.key}">${CATEGORY[place.key].label}</span>
      <h3 class="place-sheet-title">${place.name}</h3>
      <p class="place-sheet-addr">${place.address}</p>
      <div class="place-sheet-desc${place.rich ? " is-rich" : ""}">${place.desc}</div>
      <a class="line-btn line-btn-red place-sheet-link" href="${mapLink}" target="_blank" rel="noopener noreferrer">스마트서울맵</a>
    </article>`;
}

// 선택 항목이 보이도록 목록 열 내부만 스크롤 (scrollIntoView 사용 시 페이지 전체 스크롤 발생)
function scrollListItem(li) {
    const col = li.parentElement;
    const colRect = col.getBoundingClientRect();
    const liRect = li.getBoundingClientRect();

    if (liRect.top < colRect.top) col.scrollBy({ top: liRect.top - colRect.top, behavior: "smooth" });
    else if (liRect.bottom > colRect.bottom) col.scrollBy({ top: liRect.bottom - colRect.bottom, behavior: "smooth" });
}

export async function initPlaces() {
    const list = document.getElementById("s4-list");
    const columns = { hub: document.getElementById("s4-list-hub"), site: document.getElementById("s4-list-site") };
    const filterBtns = document.querySelectorAll("#s4-filters .places-filter");
    const mapEl = document.getElementById("map-s4");

    if (!mapEl || !list || !columns.hub || !columns.site) return;

    // 옛지도: 경성대지도 (일반지도와 동일 줌)
    // 정수 줌 고정: 소수 줌 단계에서 기본지도 타일 미표시 방지 / 더블클릭 확대 비활성: 마커 연속 클릭 시 추가 확대 방지 (장소 확대는 FOCUS_ZOOM 이상 유지)
    const { map, setHomeView } = createStoryMap("map-s4", {
        center: [37.5586, 126.9369],
        zoom: 7,
        historicalMap: "gyeongseong",
        mapOptions: { zoomSnap: 1, doubleClickZoom: false },
    });

    // 옛지도 표시 여부: 경성대지도 WMS 레이어 존재 확인
    const isHistorical = () => {
        let on = false;

        map.eachLayer((layer) => {
            if (layer instanceof L.TileLayer.WMS) on = true;
        });

        return on;
    };

    const layers = { hub: L.layerGroup().addTo(map), site: L.layerGroup().addTo(map) };
    let defaultBounds = null;

    // 마커 아이콘: 분류별 기본(중요 지점 빨간색 · 시위 장소 노란색) / 선택(파란색, .is-active)
    // 핀 모양 이미지 → 아래쪽 꼭짓점 기준 배치 (iconAnchor 하단 중앙), setIcon 교체 방식: 필터로 레이어 제거 후 재추가 시에도 선택 상태 유지
    const makePinIcon = (key, active) =>
        L.divIcon({
            className: "place-pin-wrap",
            html: `<span class="${CATEGORY[key].markerClass}${active ? " is-active" : ""}"></span>`,
            iconSize: [36, 36],
            iconAnchor: [18, 36],
        });
    const PIN_ICONS = {
        hub: { normal: makePinIcon("hub", false), active: makePinIcon("hub", true) },
        site: { normal: makePinIcon("site", false), active: makePinIcon("site", true) },
    };

    // 선택 장소 (마커 파란색 표시 대상)
    let activePlace = null;

    // 마커 색상: 선택 장소 파란색 + 다른 마커 위 표시, 선택 해제 시 분류 색상 복귀
    const setPinActive = (place, on) => {
        if (!place) return;

        place.marker.setIcon(PIN_ICONS[place.key][on ? "active" : "normal"]);
        place.marker.setZIndexOffset(on ? 1000 : 0);
    };
    const clearActivePin = () => {
        setPinActive(activePlace, false);
        activePlace = null;
    };

    // 전체 보기: 모든 장소 범위 맞춤 + 팝업 닫기 + 목록 선택 해제 + 마커 색상 복귀
    const fitAll = (animate) => {
        if (!defaultBounds) return;

        const zoom = Math.min(map.getBoundsZoom(defaultBounds, false, L.point(FIT_PADDING[0] * 2, FIT_PADDING[1] * 2)), FIT_MAX_ZOOM);

        map.fitBounds(defaultBounds, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, animate: animate && map.getZoom() === zoom });
    };
    const showAll = () => {
        fitAll(true);
        map.closePopup();
        list.querySelectorAll(".places-item").forEach((li) => li.classList.remove("active"));
        clearActivePin();
    };

    // 확대 상태(장소 선택 또는 전체 보기보다 확대): 호버 툴팁 숨김(.is-zoomed)
    const updateReset = () => {
        const base = defaultBounds ? map.getBoundsZoom(defaultBounds) : 7;
        const hasActive = !!list.querySelector(".places-item.active");

        mapEl.classList.toggle("is-zoomed", hasActive || map.getZoom() > base + 0.5);
    };

    map.on("zoomend", updateReset);

    // 우측 하단 전체 보기: 전체 범위 복귀 + 선택 해제
    setHomeView(() => {
        showAll();
        updateReset();
    });

    const geojson = await fetchTimeTravelData();

    // 장소 후보: 분류 · 좌표 있는 콘텐츠만
    const items = [];

    geojson.features.forEach((feature) => {
        const props = feature.properties;
        const key = Object.keys(CATEGORY).find((k) => CATEGORY[k].subId === String(props.COT_THEME_SUB_ID));

        if (key && props.COT_COORD_Y && props.COT_COORD_X) items.push({ key, props });
    });

    // 상세 API: 상세 호출 분류(중요 지점 · 시위 장소) 동시 호출 → 목록 속성 + 상세 속성 병합
    const details = await Promise.all(items.map((item) => (CATEGORY[item.key].detail ? fetchDetail(item.props.COT_CONTS_ID) : null)));
    const places = items.map((item, i) => {
        const props = Object.assign({}, item.props, details[i] || {});
        const desc = buildDesc(props);

        return {
            key: item.key,
            name: props.COT_CONTS_NAME || "알 수 없는 장소",
            address: props.COT_ADDR_FULL_NEW || props.COT_ADDR_FULL_OLD || "주소 정보 없음",
            desc: desc.html,
            rich: desc.rich,
            poiId: props.COT_CONTS_ID,
            latlng: [parseFloat(props.COT_COORD_Y), parseFloat(props.COT_COORD_X)],
        };
    });

    // 장소명 가나다순 정렬 (한국어 기준, 숫자는 크기순) → 목록 · 마커 순차 표시 순서 공통 적용
    places.sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));

    const hubCount = places.filter((p) => p.key === "hub").length;
    const siteCount = places.filter((p) => p.key === "site").length;

    setStat("hub", hubCount);
    setStat("site", siteCount);
    setStat("place-total", hubCount + siteCount);

    if (places.length) defaultBounds = L.latLngBounds(places.map((p) => p.latlng));

    // 1. 목록 + 마커 생성
    places.forEach((place) => {
        const mapLink = `https://map.seoul.go.kr/smgis2/poiViewMap?ti=11100550&pi=${place.poiId}&lang=ko`;

        place.marker = L.marker(place.latlng, { icon: PIN_ICONS[place.key].normal });

        // 호버 툴팁: 장소명 (핀 위쪽)
        place.marker.bindTooltip(place.name, { className: "place-tooltip", direction: "top", offset: [0, -34] });

        // 팝업: 지도 클릭 시 유지 (X 클릭 · 다른 장소 선택 · 재클릭 시 닫힘)
        const popupEl = createPopupContent(place, mapLink);
        const moreBtn = popupEl.querySelector(".popup-more-btn");
        const descEl = popupEl.querySelector(".popup-desc");
        const setDesc = (open) => {
            descEl.hidden = !open;
            moreBtn.textContent = open ? "접기" : "더보기";
            moreBtn.setAttribute("aria-expanded", String(open));
        };

        moreBtn.addEventListener("click", () => {
            // 모바일: 하단 시트로 상세 표시
            if (MOBILE_QUERY.matches) {
                openSheet(createSheetContent(place, mapLink));
                return;
            }

            setDesc(descEl.hidden);

            // 높이 변경 후 팝업 위치 재계산
            const popup = place.marker.getPopup();

            if (popup) popup.update();
        });

        place.marker.bindPopup(popupEl, {
            className: "story-popup",
            maxWidth: 420,
            offset: [0, -30], // 핀 꼭대기 위쪽에 팝업 배치
            closeButton: true, // X 버튼: 팝업만 닫기 (확대·선택 상태 유지)
            closeOnClick: false,
            autoPanPaddingTopLeft: [12, 60],
            autoPanPaddingBottomRight: [12, 12],
        });

        // 팝업 열릴 때 설명 접힘 상태로 초기화, 툴팁 숨김
        place.marker.on("popupopen", () => {
            setDesc(false);
            place.marker.closeTooltip();
        });

        // 분류별 열(좌 중요 지점 / 우 시위 장소)에 항목 추가
        const li = document.createElement("li");

        li.className = `places-item places-item-${place.key}`;
        li.innerHTML = `<button type="button"><i class="legend-dot legend-${place.key}"></i>${place.name}</button>`;
        columns[place.key].appendChild(li);
        place.li = li;

        const activate = () => {
            // 선택 장소 재클릭: 팝업 표시 중이면 전체 보기 복귀, X로 닫은 상태면 팝업만 다시 표시
            if (li.classList.contains("active")) {
                if (place.marker.isPopupOpen()) {
                    showAll();
                    updateReset();
                } else {
                    place.marker.openPopup();
                }

                return;
            }

            // 필터 OFF 상태면 해당 레이어 재활성화
            const btn = document.querySelector(`#s4-filters [data-filter="${place.key}"]`);

            if (btn && !btn.classList.contains("is-on")) toggleFilter(btn, true);

            list.querySelectorAll(".places-item").forEach((item) => item.classList.remove("active"));
            li.classList.add("active");
            scrollListItem(li);

            // 이전 선택 장소 유무 (현재 줌 유지 판단용)
            const hadActive = !!activePlace;

            // 마커 색상: 이전 선택 장소 복귀 → 현재 장소 파란색
            clearActivePin();
            activePlace = place;
            setPinActive(place, true);
            updateReset();

            // 이동 줌: 선택 장소 있던 상태면 현재 줌 유지, 없던 상태면 확대 줌(옛지도 표시 중이면 1단계 축소)과 현재 줌 중 큰 값
            const focusZoom = (MOBILE_QUERY.matches ? FOCUS_ZOOM_MOBILE : FOCUS_ZOOM) - (isHistorical() ? HISTORICAL_FOCUS_OFFSET : 0);
            const zoom = hadActive ? map.getZoom() : Math.max(map.getZoom(), focusZoom);
            // 팝업 공간 확보용 Y 오프셋: 지도 높이의 10% (최대 120px) → 마커를 중앙보다 약간 아래 배치
            const point = map.project(place.latlng, zoom);

            point.y -= Math.min(120, mapEl.clientHeight * 0.1);

            // 팝업은 지도 이동 완료 후 열기 (이동 애니메이션 중 팝업 autoPan 실행 시 줌 애니메이션 중단 → 타일 미표시 회색 화면 발생)
            place.marker.closePopup();

            let opened = false;
            const openAfterMove = () => {
                if (opened) return;

                opened = true;
                place.marker.openPopup();
            };

            map.once("moveend", openAfterMove);
            setTimeout(openAfterMove, 1000); // 이동 없음(moveend 미발생) 대비
            map.setView(map.unproject(point, zoom), zoom, { animate: map.getZoom() === zoom, duration: 0.8 });
        };

        li.querySelector("button").addEventListener("click", activate);

        // 마커 클릭: Leaflet 기본 즉시 팝업 열림 해제 후 activate에서 이동 완료 시점에 열기
        place.marker.off("click", place.marker._openPopup, place.marker);
        place.marker.on("click", activate);
    });

    // 2. 필터 카드 토글 (force 미전달 시 현재 상태 반전)
    function toggleFilter(btn, force) {
        const key = btn.dataset.filter;
        const on = typeof force === "boolean" ? force : !btn.classList.contains("is-on");

        btn.classList.toggle("is-on", on);
        btn.setAttribute("aria-pressed", String(on));

        if (on) map.addLayer(layers[key]);
        else map.removeLayer(layers[key]);

        // 목록 열: 숨기지 않고 흐리게 표시 (항목 클릭 시 필터 자동 재활성화)
        columns[key].classList.toggle("is-off", !on);

        if (on) return;

        columns[key].querySelectorAll(".places-item").forEach((li) => li.classList.remove("active"));

        // 꺼진 분류의 선택 장소: 마커 색상 복귀
        if (activePlace && activePlace.key === key) clearActivePin();
    }

    filterBtns.forEach((btn) => btn.addEventListener("click", () => toggleFilter(btn)));

    // 3. 섹션 진입 시 전체 보기 + 마커 순차 표시 (1회)
    new IntersectionObserver(
        (entries, observer) => {
            if (!entries.some((e) => e.isIntersecting)) return;

            observer.disconnect();
            map.invalidateSize();
            fitAll(false);

            const delay = { hub: 0, site: 0 };

            places.forEach((place) => {
                setTimeout(() => place.marker.addTo(layers[place.key]), delay[place.key]);
                delay[place.key] += 120;
            });
        },
        { threshold: 0.25 },
    ).observe(mapEl);
}