// ==========================================
// 1. FULL-SONG HQ API SOURCES (NO 30s PREVIEWS)
// ==========================================
const FULL_SONG_APIS = [
  // JioSaavn Full-Track Mirrors (320kbps MP4/AAC Full Songs)
  {
    name: "Saavn-Dev",
    type: "saavn",
    url: (q) => `https://saavn.dev/api/search/songs?query=${encodeURIComponent(q)}&limit=20`
  },
  {
    name: "Saavn-Sumit",
    type: "saavn",
    url: (q) => `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(q)}&limit=20`
  },
  {
    name: "Saavn-Harsh",
    type: "saavn",
    url: (q) => `https://jiosaavn-api-2-harsh-patel.vercel.app/api/search/songs?query=${encodeURIComponent(q)}&limit=20`
  },
  {
    name: "Saavn-Strm",
    type: "saavn",
    url: (q) => `https://saavn.me/search/songs?query=${encodeURIComponent(q)}&page=1&limit=20`
  },
  {
    name: "Saavn-Sigma",
    type: "saavn",
    url: (q) => `https://jiosaavn-api-ts.vercel.app/api/search/songs?query=${encodeURIComponent(q)}&limit=20`
  },
  // Audius Decentralized Full-Length Tracks
  {
    name: "Audius-Node1",
    type: "audius",
    url: (q) => `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=PulseStream`
  },
  {
    name: "Audius-Node2",
    type: "audius",
    url: (q) => `https://dn1.monophonic.digital/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=PulseStream`
  },
  // Jamendo Full Creative Commons Tracks
  {
    name: "Jamendo-HQ",
    type: "jamendo",
    url: (q) => `https://api.jamendo.com/v3.0/tracks/?client_id=56d30c95&format=json&limit=15&search=${encodeURIComponent(q)}`
  }
];

// ==========================================
// 2. DOM ELEMENTS & PERSISTENT STATE
// ==========================================
const searchInput = document.getElementById("searchInput");
const clearBtn = document.getElementById("clearBtn");
const resultsContainer = document.getElementById("resultsContainer");
const statusText = document.getElementById("statusText");
const latencyBadge = document.getElementById("latencyBadge");
const apiBadge = document.getElementById("apiBadge");
const likedCountEl = document.getElementById("likedCount");
const playAllBtn = document.getElementById("playAllBtn");
const moodChips = document.getElementById("moodChips");

const audio = document.getElementById("audioPlayer");
const playerBar = document.getElementById("playerBar");
const playerCover = document.getElementById("playerCover");
const playerTitle = document.getElementById("playerTitle");
const playerArtist = document.getElementById("playerArtist");
const playIcon = document.getElementById("playIcon");
const seekBar = document.getElementById("seekBar");
const currentTimeEl = document.getElementById("currentTime");
const durationEl = document.getElementById("duration");

// Full Modal Elements
const fullPlayerModal = document.getElementById("fullPlayerModal");
const modalCover = document.getElementById("modalCover");
const modalTitle = document.getElementById("modalTitle");
const modalArtist = document.getElementById("modalArtist");
const modalSource = document.getElementById("modalSource");
const modalPlayIcon = document.getElementById("modalPlayIcon");
const modalSeekBar = document.getElementById("modalSeekBar");
const modalCurrentTime = document.getElementById("modalCurrentTime");
const modalDuration = document.getElementById("modalDuration");

let activeTab = "search"; // 'search' or 'liked'
let searchResults = [];
let activeQueue = [];
let currentIndex = -1;
let currentSong = null;
let isShuffle = false;
let isRepeat = false;
let searchTimeout = null;
const searchCache = new Map();

// Load Saved Liked Playlist from localStorage
let likedSongs = JSON.parse(localStorage.getItem("chx_liked_songs") || "[]");
updateLikedBadge();

// ==========================================
// 3. UNIVERSAL FULL-SONG PARSER
// ==========================================
function parseSaavnItem(item, sourceName) {
  // Handle multiple JioSaavn API schema variations
  let streamUrl = "";
  if (Array.isArray(item.downloadUrl) && item.downloadUrl.length > 0) {
    const best = item.downloadUrl[item.downloadUrl.length - 1];
    streamUrl = best.url || best.link || "";
  } else if (typeof item.downloadUrl === "string") {
    streamUrl = item.downloadUrl;
  } else if (item.media_url) {
    streamUrl = item.media_url;
  }

  if (!streamUrl) return null;

  let cover = "https://cdn-icons-png.flaticon.com/512/3844/3844724.png";
  if (Array.isArray(item.image) && item.image.length > 0) {
    const bestImg = item.image[item.image.length - 1];
    cover = bestImg.url || bestImg.link || cover;
  } else if (typeof item.image === "string") {
    cover = item.image;
  }

  const artistName =
    item.artists?.primary?.map((a) => a.name).join(", ") ||
    item.primaryArtists ||
    item.subtitle ||
    "Unknown Artist";

  return {
    id: String(item.id || `${item.name}-${artistName}`),
    title: decodeHTML(item.name || item.title || "Untitled"),
    artist: decodeHTML(artistName),
    cover: cover.replace("http://", "https://"),
    streamUrl: streamUrl.replace("http://", "https://"),
    duration: Number(item.duration || 0),
    source: sourceName
  };
}

function normalizeTracks(json, type, sourceName) {
  try {
    if (type === "saavn") {
      const rawList =
        json?.data?.results ||
        json?.results ||
        json?.data?.songs?.results ||
        (Array.isArray(json?.data) ? json.data : []);
      return rawList.map((item) => parseSaavnItem(item, sourceName)).filter(Boolean);
    }

    if (type === "audius") {
      const list = json?.data || [];
      return list.map((item) => ({
        id: String(item.id),
        title: item.title,
        artist: item.user?.name || "Audius Artist",
        cover: item.artwork?.["480x480"] || item.artwork?.["150x150"] || "https://cdn-icons-png.flaticon.com/512/3844/3844724.png",
        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${item.id}/stream?app_name=PulseStream`,
        duration: Number(item.duration || 0),
        source: sourceName
      }));
    }

    if (type === "jamendo") {
      const list = json?.results || [];
      return list
        .map((item) => ({
          id: String(item.id),
          title: item.name,
          artist: item.artist_name,
          cover: item.image || "https://cdn-icons-png.flaticon.com/512/3844/3844724.png",
          streamUrl: item.audio,
          duration: Number(item.duration || 0),
          source: sourceName
        }))
        .filter((t) => t.streamUrl);
    }

    return [];
  } catch (e) {
    return [];
  }
}

function decodeHTML(str) {
  if (!str) return "";
  const txt = document.createElement("textarea");
  txt.innerHTML = str;
  return txt.value;
}

// ==========================================
// 4. ULTRA-FAST FULL SONG SEARCH (1-2 SEC)
// ==========================================
async function fastSearch(query) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return;

  if (activeTab !== "search") switchTab("search", false);

  if (searchCache.has(cleanQuery.toLowerCase())) {
    searchResults = searchCache.get(cleanQuery.toLowerCase());
    renderTrackList(searchResults);
    statusText.textContent = `${searchResults.length} full songs ready`;
    latencyBadge.textContent = "0.01s";
    latencyBadge.classList.remove("hidden");
    return;
  }

  const startTime = performance.now();
  statusText.textContent = `Fetching full HQ songs...`;
  resultsContainer.innerHTML = `
    <div class="flex flex-col items-center justify-center py-14 text-slate-400">
      <div class="w-9 h-9 border-2 border-fuchsia-500 border-t-transparent rounded-full animate-spin mb-3"></div>
      <p class="text-xs font-medium">Searching 320kbps Full Tracks...</p>
    </div>
  `;

  let firstHit = false;
  let collected = [];
  const seen = new Set();

  const tasks = FULL_SONG_APIS.map(async (api) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    try {
      const res = await fetch(api.url(cleanQuery), { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return;

      const json = await res.json();
      const tracks = normalizeTracks(json, api.type, api.name);

      if (tracks.length > 0) {
        tracks.forEach((t) => {
          const key = `${t.title.toLowerCase()}-${t.artist.toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            collected.push(t);
          }
        });

        // Prioritize Saavn full tracks first
        collected.sort((a, b) => (b.source.startsWith("Saavn") ? 1 : 0) - (a.source.startsWith("Saavn") ? 1 : 0));

        if (!firstHit) {
          firstHit = true;
          const sec = ((performance.now() - startTime) / 1000).toFixed(2);
          latencyBadge.textContent = `${sec}s`;
          latencyBadge.classList.remove("hidden");
          apiBadge.textContent = api.name;
        }

        searchResults = [...collected];
        searchCache.set(cleanQuery.toLowerCase(), searchResults);
        statusText.textContent = `${searchResults.length} full songs for "${cleanQuery}"`;
        if (activeTab === "search") renderTrackList(searchResults);
      }
    } catch (e) {
      clearTimeout(timeoutId);
    }
  });

  await Promise.allSettled(tasks);

  if (collected.length === 0 && activeTab === "search") {
    resultsContainer.innerHTML = `
      <div class="text-center py-12 text-slate-400 text-sm">
        No full songs found for "${cleanQuery}". Try another spelling!
      </div>
    `;
    statusText.textContent = "0 results";
  }
}

// ==========================================
// 5. LIKE ❤️ & SAVED PLAYLIST SYSTEM
// ==========================================
function isSongLiked(songId) {
  return likedSongs.some((s) => s.id === songId);
}

function toggleLikeById(event, idx) {
  if (event) event.stopPropagation();
  const list = activeTab === "liked" ? likedSongs : searchResults;
  const song = list[idx];
  if (!song) return;

  const existingIdx = likedSongs.findIndex((s) => s.id === song.id);
  if (existingIdx > -1) {
    likedSongs.splice(existingIdx, 1);
  } else {
    likedSongs.unshift(song);
  }

  localStorage.setItem("chx_liked_songs", JSON.stringify(likedSongs));
  updateLikedBadge();
  syncPlayerLikeIcons();

  if (activeTab === "liked") {
    renderTrackList(likedSongs);
    statusText.textContent = `${likedSongs.length} saved songs in My Playlist`;
  } else {
    renderTrackList(searchResults);
  }
}

function toggleCurrentSongLike() {
  if (!currentSong) return;
  const existingIdx = likedSongs.findIndex((s) => s.id === currentSong.id);
  if (existingIdx > -1) {
    likedSongs.splice(existingIdx, 1);
  } else {
    likedSongs.unshift(currentSong);
  }
  localStorage.setItem("chx_liked_songs", JSON.stringify(likedSongs));
  updateLikedBadge();
  syncPlayerLikeIcons();

  if (activeTab === "liked") {
    renderTrackList(likedSongs);
  } else {
    renderTrackList(searchResults);
  }
}

function updateLikedBadge() {
  likedCountEl.textContent = likedSongs.length;
}

function syncPlayerLikeIcons() {
  const liked = currentSong && isSongLiked(currentSong.id);
  const iconHTML = liked
    ? `<i class="fa-solid fa-heart text-rose-500"></i>`
    : `<i class="fa-regular fa-heart text-slate-300"></i>`;
  document.getElementById("miniLikeBtn").innerHTML = iconHTML;
  document.getElementById("modalLikeBtn").innerHTML = iconHTML;
}

// ==========================================
// 6. TABS & RENDER TRACK LIST
// ==========================================
function switchTab(tab, shouldRender = true) {
  activeTab = tab;
  const tabSearch = document.getElementById("tabSearch");
  const tabLiked = document.getElementById("tabLiked");

  if (tab === "search") {
    tabSearch.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white shadow-md shadow-purple-600/25 transition flex items-center justify-center gap-1.5";
    tabLiked.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-white/[0.05] text-slate-300 border border-white/10 hover:bg-white/10 transition flex items-center justify-center gap-1.5";
    moodChips.classList.remove("hidden");
    if (shouldRender) {
      statusText.textContent = `${searchResults.length} full songs`;
      renderTrackList(searchResults);
    }
  } else {
    tabLiked.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-md shadow-rose-600/25 transition flex items-center justify-center gap-1.5";
    tabSearch.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-white/[0.05] text-slate-300 border border-white/10 hover:bg-white/10 transition flex items-center justify-center gap-1.5";
    moodChips.classList.add("hidden");
    statusText.textContent = `${likedSongs.length} saved songs in My Playlist`;
    renderTrackList(likedSongs);
  }
}

function renderTrackList(songs) {
  if (!songs || songs.length === 0) {
    playAllBtn.classList.add("hidden");
    resultsContainer.innerHTML =
      activeTab === "liked"
        ? `<div class="text-center py-14 text-slate-400 text-sm">Abhi koi song like nahi kiya hai.<br/>Kisi bhi song ke samne ❤️ dabakar playlist mein save karein!</div>`
        : `<div class="text-center py-14 text-slate-400 text-sm">Search any song above to play full tracks.</div>`;
    return;
  }

  playAllBtn.classList.remove("hidden");
  resultsContainer.innerHTML = songs
    .map((song, idx) => {
      const isPlayingThis = currentSong && currentSong.id === song.id;
      const liked = isSongLiked(song.id);
      const durText = song.duration ? formatTime(song.duration) : "Full HQ";

      return `
      <div onclick="startPlaybackFromList(${idx})" class="track-card ${isPlayingThis ? "active-track" : ""} flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer active:scale-[0.99]">
        <div class="relative shrink-0">
          <img src="${song.cover}" alt="art" class="w-13 h-13 w-12 h-12 rounded-xl object-cover bg-slate-800" loading="lazy" />
          ${
            isPlayingThis
              ? `<div class="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center text-fuchsia-400 text-xs"><i class="fa-solid fa-volume-high"></i></div>`
              : ""
          }
        </div>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-bold ${isPlayingThis ? "text-fuchsia-300" : "text-white"} truncate">${song.title}</h3>
          <p class="text-xs text-slate-400 truncate mt-0.5">${song.artist}</p>
          <div class="flex items-center gap-2 mt-1">
            <span class="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-emerald-300 font-medium">${durText}</span>
            <span class="text-[10px] text-slate-500">${song.source}</span>
          </div>
        </div>
        <button onclick="toggleLikeById(event, ${idx})" class="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-lg shrink-0 transition active:scale-125" title="Save to Playlist">
          <i class="${liked ? "fa-solid fa-heart text-rose-500" : "fa-regular fa-heart text-slate-400"}"></i>
        </button>
      </div>
    `;
    })
    .join("");
}

// ==========================================
// 7. CONTINUOUS PLAYBACK & BACKGROUND CONTROLS
// ==========================================
function startPlaybackFromList(idx) {
  activeQueue = activeTab === "liked" ? [...likedSongs] : [...searchResults];
  playTrackAtIndex(idx);
}

function playAllCurrent() {
  const list = activeTab === "liked" ? likedSongs : searchResults;
  if (list.length > 0) {
    activeQueue = [...list];
    playTrackAtIndex(0);
  }
}

function playTrackAtIndex(idx) {
  if (!activeQueue.length) return;
  if (idx < 0) idx = activeQueue.length - 1;
  if (idx >= activeQueue.length) idx = 0;

  currentIndex = idx;
  currentSong = activeQueue[currentIndex];

  audio.src = currentSong.streamUrl;
  audio
    .play()
    .then(() => {
      updatePlayIcons(true);
      updateLockscreenNotification(currentSong);
    })
    .catch(() => {
      // Auto-skip to next song if stream fails
      if (activeQueue.length > 1) {
        setTimeout(() => playNext(), 400);
      }
    });

  // Update Mini & Full Player UI
  playerTitle.textContent = currentSong.title;
  playerArtist.textContent = currentSong.artist;
  playerCover.src = currentSong.cover;

  modalTitle.textContent = currentSong.title;
  modalArtist.textContent = currentSong.artist;
  modalCover.src = currentSong.cover;
  modalSource.textContent = `${currentSong.source} • Full HQ`;

  playerBar.classList.remove("translate-y-full");
  syncPlayerLikeIcons();
  renderTrackList(activeTab === "liked" ? likedSongs : searchResults);
}

function togglePlayPause() {
  if (!audio.src) return;
  if (audio.paused) {
    audio.play();
    updatePlayIcons(true);
  } else {
    audio.pause();
    updatePlayIcons(false);
  }
}

function playNext() {
  if (!activeQueue.length) return;
  if (isShuffle && activeQueue.length > 1) {
    const rand = Math.floor(Math.random() * activeQueue.length);
    playTrackAtIndex(rand);
  } else {
    playTrackAtIndex(currentIndex + 1);
  }
}

function playPrev() {
  if (!activeQueue.length) return;
  if (audio.currentTime > 4) {
    audio.currentTime = 0;
  } else {
    playTrackAtIndex(currentIndex - 1);
  }
}

function toggleShuffle() {
  isShuffle = !isShuffle;
  document.getElementById("shuffleBtn").className = isShuffle
    ? "text-fuchsia-400 text-lg transition"
    : "text-slate-400 hover:text-white text-lg transition";
}

function toggleRepeat() {
  isRepeat = !isRepeat;
  audio.loop = isRepeat;
  document.getElementById("repeatBtn").className = isRepeat
    ? "text-fuchsia-400 text-lg transition"
    : "text-slate-400 hover:text-white text-lg transition";
}

function toggleFullPlayer(show) {
  if (show) {
    fullPlayerModal.classList.remove("hidden");
    fullPlayerModal.classList.add("flex");
  } else {
    fullPlayerModal.classList.add("hidden");
    fullPlayerModal.classList.remove("flex");
  }
}

function updatePlayIcons(isPlaying) {
  const cls = isPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
  playIcon.className = cls;
  modalPlayIcon.className = cls;
  if (isPlaying) {
    modalCover.classList.add("spinning");
  } else {
    modalCover.classList.remove("spinning");
  }
}

// Continuous Non-Stop Auto-Next when song ends
audio.addEventListener("ended", () => {
  if (!isRepeat) {
    playNext();
  }
});

// Sync Progress Bars
audio.addEventListener("timeupdate", () => {
  if (!isNaN(audio.duration) && audio.duration > 0) {
    const pct = (audio.currentTime / audio.duration) * 100;
    seekBar.value = pct;
    modalSeekBar.value = pct;
    const cur = formatTime(audio.currentTime);
    const dur = formatTime(audio.duration);
    currentTimeEl.textContent = cur;
    durationEl.textContent = dur;
    modalCurrentTime.textContent = cur;
    modalDuration.textContent = dur;
  }
});

seekBar.addEventListener("input", () => {
  if (!isNaN(audio.duration)) audio.currentTime = (seekBar.value / 100) * audio.duration;
});

modalSeekBar.addEventListener("input", () => {
  if (!isNaN(audio.duration)) audio.currentTime = (modalSeekBar.value / 100) * audio.duration;
});

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

// Background Notification & Lockscreen Controls (Media Session API)
function updateLockscreenNotification(song) {
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist,
      album: "PulseStream Full HQ",
      artwork: [
        { src: song.cover, sizes: "192x192", type: "image/jpeg" },
        { src: song.cover, sizes: "512x512", type: "image/jpeg" }
      ]
    });

    navigator.mediaSession.setActionHandler("play", () => {
      audio.play();
      updatePlayIcons(true);
    });
    navigator.mediaSession.setActionHandler("pause", () => {
      audio.pause();
      updatePlayIcons(false);
    });
    navigator.mediaSession.setActionHandler("previoustrack", playPrev);
    navigator.mediaSession.setActionHandler("nexttrack", playNext);
  }
}

// Search & Quick Chips Handlers
function quickSearch(term) {
  searchInput.value = term;
  clearBtn.classList.remove("hidden");
  fastSearch(term);
}

searchInput.addEventListener("input", (e) => {
  const val = e.target.value;
  clearBtn.classList.toggle("hidden", !val);
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    if (val.trim().length >= 2) fastSearch(val);
  }, 250);
});

clearBtn.addEventListener("click", () => {
  searchInput.value = "";
  clearBtn.classList.add("hidden");
  searchInput.focus();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

window.addEventListener("DOMContentLoaded", () => {
  fastSearch("Arijit Singh hits");
});
