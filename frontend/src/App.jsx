import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Home from "./pages/Home";
import Volunteer from "./pages/Volunteer";
import Shelter from "./pages/Shelter";
import CollectionPoint from "./pages/CollectionPoint";

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <div className="min-h-screen bg-gradient-to-b from-sky-100 via-white to-blue-50 text-slate-800">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/volunteer" element={<Volunteer />} />
          <Route path="/shelter" element={<Shelter />} />
          <Route path="/collection-point" element={<CollectionPoint />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}