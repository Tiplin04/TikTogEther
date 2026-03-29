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
// При переносе в свой проект замените содержимое объекта на свой конфиг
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

// Тестовые вертикальные видео
const VIDEOS = [
  {
    url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    author: "@nature_lover",
    description: "Красивый вид на океан 🌊 #природа #отдых",
  },
  {
    url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    author: "@travel_guy",
    description: "Побег из города 🚗💨 #путешествие #горы",
  },
  {
    url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    author: "@funny_moments",
    description: "Немного веселья вам в ленту 😂 #юмор",
  },
  {
    url: "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4",
    author: "@auto_moto",
    description: "Отличная поездка на закате 🌅 #авто",
  }
];

export default function App() {
  const [user, setUser] = useState(null);
  const [roomData, setRoomData] = useState(null);
  const [isMuted, setIsMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const videoRef = useRef(null);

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
          await setDoc(roomRef, {
            videoIndex: 0,
            skipVotes: [],
            usersMap: {
              [user.uid]: userData
            }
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

  // 3. Плавная смена видео
  useEffect(() => {
    if (videoRef.current && roomData) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(e => console.log("Autoplay blocked. User action needed."));
    }
  }, [roomData?.videoIndex]);

  // 4. Логика голосования через скролл/свайп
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
        await updateDoc(roomRef, {
          videoIndex: (roomData.videoIndex + 1) % VIDEOS.length,
          skipVotes: []
        });
      } else {
        await updateDoc(roomRef, { skipVotes: arrayUnion(user.uid) });
      }
    } else {
      await updateDoc(roomRef, { skipVotes: arrayRemove(user.uid) });
    }
  };

  // Обработчики управления (Скролл и Тач)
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
      setShowUsersModal(false);
    } catch (error) {
      console.error("Google login failed", error);
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
    if (videoRef.current) videoRef.current.muted = !isMuted;
  };

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black text-white">
        <div className="animate-pulse flex flex-col items-center">
          <div className="h-12 w-12 border-4 border-t-pink-500 border-r-cyan-500 border-b-pink-500 border-l-cyan-500 rounded-full animate-spin mb-4"></div>
          <p>Синхронизация...</p>
        </div>
      </div>
    );
  }

  const currentVideo = VIDEOS[roomData?.videoIndex || 0];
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
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">1.2M</span>
          </button>
          
          <button className="flex flex-col items-center group">
            <div className="p-3 bg-black/20 rounded-full backdrop-blur-sm group-hover:bg-black/40 transition">
              <MessageCircle size={28} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">45K</span>
          </button>

          <button className="flex flex-col items-center group">
            <div className="p-3 bg-black/20 rounded-full backdrop-blur-sm group-hover:bg-black/40 transition">
              <Share2 size={28} className="text-white drop-shadow-lg" />
            </div>
            <span className="text-white text-xs mt-1 font-semibold drop-shadow-md">Share</span>
          </button>

          {/* Индикатор скипа (загорается цветом при голосовании) */}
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
          <h3 className="text-white font-bold text-lg drop-shadow-md">{currentVideo.author}</h3>
          <p className="text-white text-sm mt-1 drop-shadow-md mr-16">
            {currentVideo.description}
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
            
            <div className="flex-1 overflow-y-auto space-y-3 pb-20">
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

            <div className="absolute bottom-6 left-6 right-6">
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