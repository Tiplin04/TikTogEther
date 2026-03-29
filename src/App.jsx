import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged,
  signInWithCustomToken,
  GoogleAuthProvider,
  signInWithPopup
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc, 
  onSnapshot,
  arrayUnion,
  arrayRemove,
  deleteField
} from 'firebase/firestore';
import { Heart, MessageCircle, Share2, SkipForward, Users, Volume2, VolumeX, X, LogIn } from 'lucide-react';

// Инициализация Firebase
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {
  apiKey: "AIzaSyAiOYFoMIgQywLeXNYK7RuHfL3UBMabiDM",
  authDomain: "tiktogether.firebaseapp.com",
  projectId: "tiktogether",
  storageBucket: "tiktogether.firebasestorage.app",
  messagingSenderId: "630076641616",
  appId: "1:630076641616:web:8172dbae3d84410787dc55"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'synctok-default-app';

// Огромный пул случайных видео для симуляции бесконечного API
const VIDEO_POOL = [
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4", author: "@nature_lover", description: "Красивый вид на океан 🌊" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4", author: "@travel_guy", description: "Побег из города 🚗💨" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4", author: "@funny_moments", description: "Немного веселья вам в ленту 😂" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4", author: "@auto_moto", description: "Отличная поездка на закате 🌅" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4", author: "@sci_fi_geek", description: "Эпичные моменты кино 🍿" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4", author: "@rally_fans", description: "Дрифт по грязи! 🏎️" },
  { url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4", author: "@weird_art", description: "Странная анимация 🤯" }
];

// Функция-симулятор запроса к API TikTok. 
// В будущем ты удалишь этот код и вставишь сюда fetch-запрос к RapidAPI TikTok
const fetchNewVideosFromAPI = async () => {
  // Имитируем задержку интернета
  await new Promise(resolve => setTimeout(resolve, 800));
  
  // Берем 3 случайных видео из пула, чтобы лента генерировалась бесконечно
  const newBatch = [];
  for(let i = 0; i < 3; i++) {
    const randomVideo = VIDEO_POOL[Math.floor(Math.random() * VIDEO_POOL.length)];
    // Создаем уникальный ID для каждого добавления, чтобы React корректно их отображал
    newBatch.push({
      ...randomVideo,
      id: Math.random().toString(36).substring(7),
      likes: Math.floor(Math.random() * 500) + "K",
      comments: Math.floor(Math.random() * 10) + "K"
    });
  }
  return newBatch;
};

export default function App() {
  const [user, setUser] = useState(null);
  const [roomData, setRoomData] = useState(null);
  const [isMuted, setIsMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [showUsersModal, setShowUsersModal] = useState(false);
  
  const videoRef = useRef(null);
  const isFetchingAPI = useRef(false); // Защита от двойного скачивания

  // 1. Авторизация
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth error:", error);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // 2. Синхронизация комнаты через Firestore
  useEffect(() => {
    if (!user) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', 'main-room');

    const myAvatar = user.photoURL || `https://api.dicebear.com/9.x/bottts/svg?seed=${user.uid}`;
    const myName = user.displayName || `Зритель_${user.uid.substring(0, 4)}`;

    const joinRoom = async () => {
      try {
        const snap = await getDoc(roomRef);
        const userData = { uid: user.uid, name: myName, avatar: myAvatar };

        if (!snap.exists()) {
          // Если комната только создана, скачиваем первую пачку видео
          const initialVideos = await fetchNewVideosFromAPI();
          await setDoc(roomRef, {
            videoIndex: 0,
            playlist: initialVideos,
            skipVotes: [],
            usersMap: { [user.uid]: userData }
          });
        } else {
          await updateDoc(roomRef, {
            [`usersMap.${user.uid}`]: userData
          });
        }
      } catch (error) {
        console.error("Error joining room:", error);
      }
    };

    joinRoom();

    const unsubscribe = onSnapshot(roomRef, 
      (docSnap) => {
        if (docSnap.exists()) {
          setRoomData(docSnap.data());
          setLoading(false);
        }
      },
      (error) => console.error("Snapshot error:", error)
    );

    return () => {
      unsubscribe();
      if (user) {
        updateDoc(roomRef, {
          [`usersMap.${user.uid}`]: deleteField(),
          skipVotes: arrayRemove(user.uid)
        }).catch(console.error);
      }
    };
  }, [user]);

  // 3. Смена видео
  useEffect(() => {
    if (videoRef.current && roomData) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(e => console.log("Autoplay blocked. User action needed."));
    }
  }, [roomData?.videoIndex]);

  // 4. Логика голосования и БЕСКОНЕЧНОЙ ЛЕНТЫ
  const executeVote = async (voteToAdd) => {
    if (!roomData || !user) return;
    
    const currentVotes = roomData.skipVotes || [];
    const isCurrentlyVoted = currentVotes.includes(user.uid);

    if (voteToAdd && isCurrentlyVoted) return;
    if (!voteToAdd && !isCurrentlyVoted) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', 'main-room');
    const activeCount = Object.keys(roomData.usersMap || {}).length || 1; 
    const requiredVotes = Math.floor(activeCount / 2) + 1;

    if (voteToAdd) {
      const newVotesCount = currentVotes.length + 1;
      
      if (newVotesCount >= requiredVotes) {
        // Порог достигнут - переключаем видео
        const nextIndex = roomData.videoIndex + 1;
        const currentPlaylist = roomData.playlist || [];
        
        // Магия бесконечной ленты: если осталось всего 2 видео до конца плейлиста,
        // скачиваем новую партию с "сервера"!
        if (nextIndex >= currentPlaylist.length - 2 && !isFetchingAPI.current) {
           isFetchingAPI.current = true; // Ставим блок, чтобы не скачивать дважды
           try {
             const newVideos = await fetchNewVideosFromAPI();
             await updateDoc(roomRef, {
               videoIndex: nextIndex,
               skipVotes: [],
               playlist: [...currentPlaylist, ...newVideos] // Добавляем новые видео в конец базы
             });
           } catch (e) {
             console.error("Failed to fetch new videos", e);
           } finally {
             isFetchingAPI.current = false;
           }
        } else {
           // Обычное переключение
           await updateDoc(roomRef, {
             videoIndex: nextIndex,
             skipVotes: []
           });
        }
      } else {
        await updateDoc(roomRef, { skipVotes: arrayUnion(user.uid) });
      }
    } else {
      await updateDoc(roomRef, { skipVotes: arrayRemove(user.uid) });
    }
  };

  // Обработчики управления
  const scrollTimeout = useRef(null);
  const touchStartY = useRef(0);

  const handleWheel = (e) => {
    if (scrollTimeout.current) return;
    scrollTimeout.current = setTimeout(() => { scrollTimeout.current = null; }, 500);
    if (e.deltaY > 30) executeVote(true);
    else if (e.deltaY < -30) executeVote(false);
  };

  const handleTouchStart = (e) => { touchStartY.current = e.touches[0].clientY; };
  const handleTouchEnd = (e) => {
    const diff = touchStartY.current - e.changedTouches[0].clientY;
    if (diff > 50) executeVote(true);
    else if (diff < -50) executeVote(false);
  };

  const handleGoogleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Google login failed", error);
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
    if (videoRef.current) videoRef.current.muted = !isMuted;
  };

  if (loading || !roomData?.playlist) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black text-white">
        <div className="animate-pulse flex flex-col items-center">
          <div className="h-12 w-12 border-4 border-t-pink-500 border-r-cyan-500 border-b-pink-500 border-l-cyan-500 rounded-full animate-spin mb-4"></div>
          <p className="font-bold">Генерируем бесконечную ленту...</p>
        </div>
      </div>
    );
  }

  // Защита от выхода за пределы массива
  const safeIndex = Math.min(roomData.videoIndex, roomData.playlist.length - 1);
  const currentVideo = roomData.playlist[safeIndex];
  
  const activeUsers = Object.values(roomData?.usersMap || {});
  const activeUsersCount = activeUsers.length || 1;
  const skipVotesCount = roomData?.skipVotes?.length || 0;
  const requiredVotes = Math.floor(activeUsersCount / 2) + 1;
  const hasVoted = roomData?.skipVotes?.includes(user?.uid);

  return (
    <div className="relative flex h-screen w-full bg-black overflow-hidden justify-center sm:bg-gray-900">
      
      <div 
        className="relative h-full w-full sm:w-[400px] sm:h-[850px] sm:my-auto sm:rounded-3xl sm:border-[8px] sm:border-black bg-black overflow-hidden shadow-2xl"
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        
        {currentVideo && (
          <video
            ref={videoRef}
            src={currentVideo.url}
            className="absolute inset-0 h-full w-full object-cover"
            autoPlay
            loop
            playsInline
            muted={isMuted}
            onClick={toggleMute}
          />
        )}

        {/* Верхняя панель (Онлайн) */}
        <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start z-10 bg-gradient-to-b from-black/60 to-transparent pt-6 sm:pt-4">
          <button 
            onClick={() => setShowUsersModal(true)}
            className="flex items-center space-x-2 bg-black/40 px-3 py-1.5 rounded-full backdrop-blur-sm hover:bg-black/60 transition cursor-pointer"
          >
            <Users size={16} className="text-white" />
            <span className="text-white text-sm font-semibold">{activeUsersCount} онлайн</span>
          </button>
          <button onClick={toggleMute} className="p-2 bg-black/40 rounded-full backdrop-blur-sm text-white">
            {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
        </div>

        {/* Правая панель действий */}
        <div className="absolute right-4 bottom-28 flex flex-col space-y-6 items-center z-10">
          <button className="flex flex-col items-center group">
            <div className="p-3 bg-black/20 rounded-full backdrop-blur-sm group-hover:bg-black/40 transition">
              <Heart size={28} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">{currentVideo?.likes || "1.2M"}</span>
          </button>
          
          <button className="flex flex-col items-center group">
            <div className="p-3 bg-black/20 rounded-full backdrop-blur-sm group-hover:bg-black/40 transition">
              <MessageCircle size={28} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">{currentVideo?.comments || "45K"}</span>
          </button>

          <button className="flex flex-col items-center group">
            <div className="p-3 bg-black/20 rounded-full backdrop-blur-sm group-hover:bg-black/40 transition">
              <Share2 size={28} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">Share</span>
          </button>

          {/* Индикатор скипа */}
          <div className="flex flex-col items-center group mt-4">
            <div className={`p-3 rounded-full backdrop-blur-sm shadow-lg border-2 transition-all duration-300 ${
              hasVoted 
                ? 'bg-pink-500/80 border-pink-400 scale-110' 
                : 'bg-black/40 border-white/20 opacity-60'
            }`}>
              <SkipForward size={24} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-[10px] mt-1 font-bold bg-black/50 px-2 py-0.5 rounded border border-white/20 text-center leading-tight">
              Скип<br/>{skipVotesCount}/{requiredVotes}
            </span>
          </div>
        </div>

        {/* Инфо о видео */}
        <div className="absolute bottom-0 left-0 right-0 p-4 pb-8 bg-gradient-to-t from-black/80 via-black/40 to-transparent z-0 pointer-events-none">
          <h3 className="text-white font-bold text-lg drop-shadow-md">{currentVideo?.author}</h3>
          <p className="text-white text-sm mt-1 drop-shadow-md mr-16">
            {currentVideo?.description}
          </p>
          
          {isMuted && (
            <div className="mt-3 inline-flex items-center text-xs text-white/80 bg-black/40 px-2 py-1 rounded-md animate-pulse pointer-events-auto cursor-pointer" onClick={toggleMute}>
              <VolumeX size={14} className="mr-1"/> Клик для звука
            </div>
          )}
        </div>

        {/* Список зрителей */}
        {showUsersModal && (
          <div className="absolute inset-0 bg-black/90 z-50 flex flex-col p-6 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-white text-xl font-bold flex items-center">
                <Users className="mr-2" size={24} /> Зрители
              </h2>
              <button onClick={() => setShowUsersModal(false)} className="text-white/60 hover:text-white p-2">
                <X size={24} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-3 pb-4">
              {activeUsers.map(u => (
                <div key={u.uid} className={`flex items-center space-x-4 p-3 rounded-2xl border ${u.uid === user?.uid ? 'border-pink-500/50 bg-pink-500/10' : 'border-white/10 bg-white/5'}`}>
                  <img src={u.avatar} alt={u.name} className="w-12 h-12 rounded-full bg-gray-800 object-cover" />
                  <div className="flex flex-col">
                    <span className="text-white font-medium text-sm">
                      {u.name} {u.uid === user?.uid && <span className="text-pink-400 text-xs ml-1">(Вы)</span>}
                    </span>
                    <span className="text-green-400 text-xs flex items-center">
                      <span className="w-1.5 h-1.5 bg-green-400 rounded-full mr-1.5 animate-pulse"></span>
                      онлайн
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-auto">
               <button 
                  onClick={handleGoogleLogin}
                  className="w-full bg-white text-black py-3 rounded-2xl font-bold flex items-center justify-center space-x-2 hover:bg-gray-200 transition shadow-lg"
                >
                  <LogIn size={20} />
                  <span>Войти через Google</span>
               </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}