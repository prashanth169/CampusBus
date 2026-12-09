import React from 'react';
import { Link } from 'react-router-dom';
import { Bus, MapPin, ShieldCheck, Clock, Bell, Radio, ArrowLeft, CheckCircle2 } from 'lucide-react';

export default function About() {
  const features = [
    {
      icon: Radio,
      title: 'Real-Time Bus Tracking',
      desc: 'Continuous live GPS tracking powered by Socket.IO and high-precision mapping with Leaflet and Google Maps fallbacks.',
    },
    {
      icon: Clock,
      title: 'Intelligent ETA Predictions',
      desc: 'Automatic calculation of dynamic estimated arrival times for every upcoming stop along the scheduled bus route.',
    },
    {
      icon: ShieldCheck,
      title: 'Passenger Safety & SOS',
      desc: 'Instant driver emergency broadcast with audio-visual alerts dispatched directly to campus transport administrators.',
    },
    {
      icon: MapPin,
      title: 'Smart Stop Sequencing',
      desc: 'Detailed stops timeline displaying ordered routes, landmarks, boarding counts, and approaching notifications.',
    },
    {
      icon: Bell,
      title: 'Multi-Channel Notifications',
      desc: 'Immediate delay alerts, schedule updates, and urgent messages delivered via in-app feeds, Gmail SMTP, and MSG91 SMS.',
    },
    {
      icon: Bus,
      title: 'Comprehensive Fleet Control',
      desc: 'Complete administrative command over buses, routes, drivers, student allocations, and daily transit attendance reports.',
    },
  ];

  return (
    <div className="min-h-screen bg-campus-bg py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-campus-muted hover:text-campus-navy transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Portal Login
          </Link>
        </div>

        {/* Hero Card */}
        <div className="bg-white rounded-2xl p-8 sm:p-10 border border-campus-border shadow-card mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-50 text-campus-royal border border-blue-200 rounded-full text-xs font-semibold mb-4">
            <Bus className="w-3.5 h-3.5" />
            Institutional Smart Transportation
          </div>
          <h1 className="text-3xl font-extrabold text-campus-navy tracking-tight sm:text-4xl">
            CampusBus – Vasavi College of Engineering (VCE)
          </h1>
          <p className="mt-4 text-sm sm:text-base text-campus-muted leading-relaxed">
            CampusBus is an enterprise-grade transit operations and live student tracking platform built for
            Vasavi College of Engineering, Ibrahimbagh, Hyderabad (Academic Year 2026–27).
            It connects drivers, students, and transport administrators through real-time GPS telemetry,
            Hyderabad road-network routing, stop-by-stop ETAs, safety broadcasts, and attendance management.
          </p>
        </div>

        {/* Feature Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-8">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={idx}
                className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft hover:shadow-card transition"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-campus-royal flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-campus-dark">{feat.title}</h3>
                <p className="mt-2 text-xs text-campus-muted leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Design System Reference */}
        <div className="bg-campus-navy text-white rounded-2xl p-8 shadow-card flex flex-col sm:flex-row items-center justify-between gap-6">
          <div>
            <h3 className="text-lg font-bold">Ready to experience real-time tracking?</h3>
            <p className="text-xs text-slate-300 mt-1">
              Sign in with your student, driver, or administrative credentials to get started.
            </p>
          </div>
          <Link
            to="/login"
            className="px-6 py-2.5 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold rounded-xl transition shadow-sm whitespace-nowrap"
          >
            Access Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
