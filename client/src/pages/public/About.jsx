import React from 'react';
import { Link } from 'react-router-dom';
import { Bus, MapPin, ShieldCheck, Clock, Bell, Radio, ArrowLeft } from 'lucide-react';

export default function About() {
  const features = [
    {
      icon: Radio,
      title: 'Real-Time Multi-College Bus Tracking',
      desc: 'Continuous live GPS tracking powered by Socket.IO and interactive mapping across multiple colleges.',
    },
    {
      icon: Clock,
      title: 'Intelligent ETA Predictions',
      desc: 'Automatic calculation of dynamic estimated arrival times for every upcoming stop along the scheduled bus route.',
    },
    {
      icon: ShieldCheck,
      title: 'Verified Driver Approval & SOS Safety',
      desc: 'College-specific driver onboarding with administrator approval and instant emergency SOS alerts.',
    },
    {
      icon: MapPin,
      title: 'Shared Bus Stop Registry & Road Routing',
      desc: 'Colleges can reuse shared predefined bus stops or search & pin new stops on the map with road-snapped routes.',
    },
    {
      icon: Bell,
      title: 'Multi-Channel Notifications',
      desc: 'Immediate delay alerts, OTP verification, and urgent messages delivered via In-App, Gmail SMTP, and MSG91 SMS.',
    },
    {
      icon: Bus,
      title: 'College-Isolated Fleet Command',
      desc: 'Each college administrator manages their own buses, routes, drivers, student allocations, and attendance reports.',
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

        <div className="bg-white rounded-2xl p-8 sm:p-10 border border-campus-border shadow-card mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-50 text-campus-royal border border-blue-200 rounded-full text-xs font-semibold mb-4">
            <Bus className="w-3.5 h-3.5" />
            Multi-College Smart Transit Platform
          </div>
          <h1 className="text-3xl font-extrabold text-campus-navy tracking-tight sm:text-4xl">
            Campus Bus Mate
          </h1>
          <p className="mt-4 text-sm sm:text-base text-campus-muted leading-relaxed">
            Campus Bus Mate is a multi-college bus management and live GPS tracking platform connecting
            students, verified drivers, and college transport administrators on a unified, secure architecture.
          </p>
        </div>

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

        <div className="bg-campus-navy text-white rounded-2xl p-8 shadow-card flex flex-col sm:flex-row items-center justify-between gap-6">
          <div>
            <h3 className="text-lg font-bold">Ready to track your campus bus?</h3>
            <p className="text-xs text-slate-300 mt-1">
              Sign in or register as a student or driver to get started.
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
