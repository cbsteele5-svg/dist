import React, { useState, useEffect } from 'react';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  serverTimestamp,
  orderBy,
  Timestamp,
  deleteDoc,
  getDocs
} from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Building2, 
  Users, 
  ClipboardList, 
  Plus, 
  LogOut, 
  Search, 
  Phone, 
  Mail, 
  MapPin, 
  Calendar, 
  ArrowRight,
  MoreVertical,
  CheckCircle2,
  Clock,
  UserCircle2,
  ChevronRight,
  FileText,
  UserPlus,
  Trash2,
  X
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { useAuth } from './AuthContext';
import { format, formatDistanceToNow } from 'date-fns';

// --- Types ---

const IS_SHARED_ENV = window.location.hostname.includes('ais-pre');

interface Company {
  id: string;
  name: string;
  status: 'Active Lead' | 'Customer' | 'Dormant';
  assignedAgentId: string | null;
  lastInteractionAt: Timestamp | null;
  lastInteractionType: 'email' | 'phone' | 'site_visit' | null;
  nextInteractionAt: Timestamp | null;
  nextInteractionType: 'email' | 'phone' | 'site_visit' | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  title: string;
}

interface Note {
  id: string;
  content: string;
  authorId: string;
  createdAt: Timestamp;
}

interface Interaction {
  id: string;
  type: 'email' | 'phone' | 'site_visit';
  date: Timestamp;
  summary: string;
  agentId: string;
}

interface TimelineItem {
  id: string;
  type: 'email' | 'phone' | 'site_visit' | 'note';
  date: Date;
  summary?: string;
  content?: string;
  authorId?: string;
  agentId?: string;
}

interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'admin' | 'branch_manager' | 'agent' | 'guest';
  isActive?: boolean;
}

// --- Components ---

const Sidebar = ({ activeTab, setActiveTab }: { activeTab: string, setActiveTab: (t: string) => void }) => {
  const { logout, profile } = useAuth();
  const isAdmin = profile?.role === 'admin' || profile?.role === 'branch_manager';

  return (
    <div className="w-64 bg-slate-900 h-screen flex flex-col border-r border-slate-800 text-slate-300">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-8">
          <div className="bg-indigo-600 p-2 rounded-lg">
            <Building2 className="text-white w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">CLDC INC. CRM</h1>
        </div>
        
        <nav className="space-y-2">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: ClipboardList },
            { id: 'companies', label: 'Companies', icon: Building2 },
            ...(isAdmin ? [{ id: 'users', label: 'Team Members', icon: Users }] : []),
          ].map((item) => (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                activeTab === item.id 
                  ? 'bg-indigo-600/10 text-indigo-400 font-medium' 
                  : 'hover:bg-white/5 hover:text-white'
              }`}
            >
              <item.icon size={20} />
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="mt-auto p-6 border-t border-slate-800">
        <div className="flex items-center gap-3 mb-6 px-2">
          <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-300 ring-2 ring-slate-800">
             {profile?.displayName?.charAt(0) || <UserCircle2 />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{profile?.displayName}</p>
            <p className="text-xs text-slate-500 truncate capitalize">{profile?.role}</p>
          </div>
        </div>
        <button 
          onClick={logout}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-red-500/10 hover:text-red-400 transition-colors duration-200 text-slate-400"
        >
          <LogOut size={20} />
          Sign Out
        </button>
      </div>
    </div>
  );
};

const Dashboard = ({ 
  onSelectCompany, 
  onLogInteraction,
  onDeleteCompany,
  users
}: { 
  onSelectCompany: (c: Company) => void,
  onLogInteraction: (c: Company, type?: Interaction['type']) => void,
  onDeleteCompany: (c: Company) => void,
  users: Record<string, UserProfile>
}) => {
  const { profile } = useAuth();
  const [myCompanies, setMyCompanies] = useState<Company[]>([]);
  const [upcoming, setUpcoming] = useState<Company[]>([]);

  useEffect(() => {
    if (!profile) return;
    const isAdmin = profile.role === 'admin' || profile.role === 'branch_manager';
    const q = isAdmin 
      ? query(collection(db, 'companies'))
      : query(collection(db, 'companies'), where('assignedAgentId', '==', profile.uid));
      
    return onSnapshot(q, (snapshot) => {
      const companies = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company));
      setMyCompanies(companies);
      
      // Filter for upcoming items that are assigned to the current user 
      // This makes the "Your agenda" section personal even for admins
      const withSchedule = companies.filter(c => 
        c.nextInteractionAt && 
        (profile.role === 'admin' || profile.role === 'branch_manager' ? true : c.assignedAgentId === profile.uid)
      );
      
      setUpcoming(withSchedule.sort((a, b) => {
        const aSec = (a.nextInteractionAt && 'seconds' in a.nextInteractionAt) ? a.nextInteractionAt.seconds : 0;
        const bSec = (b.nextInteractionAt && 'seconds' in b.nextInteractionAt) ? b.nextInteractionAt.seconds : 0;
        return aSec - bSec;
      }));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'companies');
    });
  }, [profile]);

  // Derive pending count specifically for the current user's agenda
  const myPendingCount = upcoming.filter(c => 
    c.nextInteractionAt && 
    'toDate' in c.nextInteractionAt && 
    c.nextInteractionAt.toDate() < new Date() &&
    c.assignedAgentId === profile?.uid
  ).length;

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">CLDC Dashboard</h2>
          <p className="text-slate-500 mt-1">Hello, {profile?.displayName?.split(' ')[0]}. Here's your agenda.</p>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
          <div className="bg-blue-50 w-12 h-12 rounded-2xl flex items-center justify-center mb-4 text-blue-600">
            <Building2 size={24} />
          </div>
          <p className="text-sm font-medium text-slate-500 uppercase tracking-wider">
            {profile?.role === 'admin' || profile?.role === 'branch_manager' ? 'Global Accounts' : 'My Accounts'}
          </p>
          <p className="text-4xl font-bold text-slate-900 mt-2">{myCompanies.length}</p>
        </div>
        
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
          <div className="bg-emerald-50 w-12 h-12 rounded-2xl flex items-center justify-center mb-4 text-emerald-600">
            <CheckCircle2 size={24} />
          </div>
          <p className="text-sm font-medium text-slate-500 uppercase tracking-wider">Your Follow-ups Pending</p>
          <p className="text-4xl font-bold text-slate-900 mt-2">
            {myPendingCount}
          </p>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
          <div className="bg-amber-50 w-12 h-12 rounded-2xl flex items-center justify-center mb-4 text-amber-600">
            <Clock size={24} />
          </div>
          <p className="text-sm font-medium text-slate-500 uppercase tracking-wider">Avg. Response Time</p>
          <p className="text-4xl font-bold text-slate-900 mt-2">2.4d</p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="text-indigo-600" size={18} />
            Follow-up Agenda (Next Actions)
          </h3>
          <button className="text-sm text-indigo-600 font-semibold hover:underline">View Complete Schedule</button>
        </div>
        <div className="divide-y divide-slate-100">
          {upcoming.length > 0 ? (
            upcoming.map(company => (
              <div 
                key={company.id}
                onClick={() => onSelectCompany(company)}
                className="w-full flex items-center p-6 hover:bg-slate-50 transition-colors text-left group cursor-pointer"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-900 text-lg leading-tight">{company.name}</h4>
                    {company.nextInteractionAt && company.nextInteractionAt.toDate() < new Date() && (
                      <span className="bg-red-100 text-red-600 text-[10px] font-black uppercase px-2 py-0.5 rounded-md tracking-tighter">Overdue</span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 mt-1">
                     <span className={`flex items-center gap-1.5 text-sm font-medium ${
                       company.nextInteractionAt && company.nextInteractionAt.toDate() < new Date() ? 'text-red-500' : 'text-slate-500'
                     }`}>
                       <Clock size={14} />
                       {company.nextInteractionAt && 'toDate' in company.nextInteractionAt ? format(company.nextInteractionAt.toDate(), 'MMM d, h:mm a') : 'Scheduled'}
                     </span>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1">
                    {[
                      { id: 'email', icon: Mail, color: 'sky' },
                      { id: 'phone', icon: Phone, color: 'emerald' },
                      { id: 'site_visit', icon: MapPin, color: 'amber' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onLogInteraction(company, opt.id as any);
                        }}
                        className={`p-2 rounded-xl transition-all hover:scale-110 active:scale-95 ${
                          company.nextInteractionType === opt.id 
                            ? `text-${opt.color}-600 bg-${opt.color}-50` 
                            : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
                        }`}
                        title={`Schedule Next ${opt.id === 'site_visit' ? 'Visit' : opt.id}`}
                      >
                        <opt.icon size={18} />
                      </button>
                    ))}
                  </div>
                  <div className="w-px h-10 bg-slate-100 mx-2" />
                  <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border-2 transition-all ${
                    company.nextInteractionType === 'email' ? 'border-sky-100 bg-sky-50 text-sky-600' :
                    company.nextInteractionType === 'phone' ? 'border-emerald-100 bg-emerald-50 text-emerald-600' :
                    'border-amber-100 bg-amber-50 text-amber-600'
                  }`}>
                    {company.nextInteractionType === 'email' ? <Mail size={16}/> :
                     company.nextInteractionType === 'phone' ? <Phone size={16}/> :
                     <MapPin size={16}/>}
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {company.nextInteractionType === 'site_visit' ? 'Visit' : company.nextInteractionType}
                    </span>
                  </div>
                  <ChevronRight size={20} className="text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            ))
          ) : (
            <div className="p-12 text-center text-slate-500">
              No follow-ups scheduled yet. Add a next action to a company!
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const CompanyList = ({ 
  onSelectCompany, 
  onLogInteraction,
  onDeleteCompany,
  users
}: { 
  onSelectCompany: (c: Company) => void,
  onLogInteraction: (c: Company, type?: Interaction['type']) => void,
  onDeleteCompany: (c: Company) => void,
  users: Record<string, UserProfile>
}) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStatus, setNewStatus] = useState<'Active Lead' | 'Customer' | 'Dormant'>('Active Lead');
  const { profile } = useAuth();

  useEffect(() => {
    const q = query(collection(db, 'companies'), orderBy('name'));
    return onSnapshot(q, (snapshot) => {
      setCompanies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'companies');
    });
  }, []);

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await addDoc(collection(db, 'companies'), {
        name: newName,
        status: newStatus,
        assignedAgentId: profile?.uid || null,
        lastInteractionAt: null,
        lastInteractionType: null,
        nextInteractionAt: null,
        nextInteractionType: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewName('');
      setNewStatus('Active Lead');
      setIsAdding(false);
    } catch (error) {
      console.error(error);
    }
  };

  const filtered = companies.filter(c => c.name.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <header className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Portfolio</h2>
          <p className="text-slate-500">Managing {companies.length} business entities.</p>
        </div>
        <button 
          onClick={() => setIsAdding(true)}
          className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-3 rounded-2xl font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all transform active:scale-95"
        >
          <Plus size={20} />
          New Company
        </button>
      </header>

      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
        <input 
          type="text" 
          placeholder="Search by company name..."
          className="w-full pl-12 pr-4 py-4 rounded-3xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all bg-white"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full">
          <thead className="bg-slate-50 border-b border-slate-100 text-left">
            <tr>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Company</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Assigned Agent</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest">Next Action</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-right">Last Activity</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-right w-[137px]">Status</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-right">Next Contact</th>
              <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(company => (
              <tr key={company.id} className="hover:bg-slate-50/50 transition-colors group h-[120px]">
                <td className="px-6 py-6 font-bold text-slate-900 text-lg cursor-pointer" onClick={() => onSelectCompany(company)}>
                  {company.name}
                </td>
                <td className="px-6 py-6">
                  {company.assignedAgentId ? (
                    <div className="flex items-center gap-2 text-slate-700 font-medium">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                        {users[company.assignedAgentId]?.displayName?.charAt(0) || 'A'}
                      </div>
                      {users[company.assignedAgentId]?.displayName || 'Unknown'}
                    </div>
                  ) : (
                    <span className="text-slate-400 italic">Unassigned</span>
                  )}
                </td>
                <td className="px-6 py-6 font-medium">
                  {company.nextInteractionAt ? (
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
                        {company.nextInteractionType === 'email' ? <Mail size={14}/> :
                         company.nextInteractionType === 'phone' ? <Phone size={14}/> :
                         <MapPin size={14}/>}
                      </div>
                      <div className="flex flex-col">
                        <span className="text-slate-900 font-bold text-sm">
                          {company.nextInteractionAt && 'toDate' in company.nextInteractionAt ? format(company.nextInteractionAt.toDate(), 'MMM d') : 'Pending'}
                        </span>
                        <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                          {company.nextInteractionType === 'site_visit' ? 'Visit' : company.nextInteractionType}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </td>
                <td className="px-6 py-6 text-right font-medium">
                  {company.lastInteractionAt ? (
                    <div className="flex flex-col items-end">
                      <span className="text-sm text-slate-700">
                        {company.lastInteractionAt && 'toDate' in company.lastInteractionAt ? formatDistanceToNow(company.lastInteractionAt.toDate(), { addSuffix: true }) : 'N/A'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                        Last Contact
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-300 italic text-xs">No history</span>
                  )}
                </td>
                <td className="px-6 py-6 text-right w-[137px]">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                    company.status === 'Customer' ? 'bg-emerald-100 text-emerald-700' : 
                    company.status === 'Active Lead' ? 'bg-indigo-100 text-indigo-700' :
                    'bg-slate-100 text-slate-400'
                  }`}>
                    {company.status || 'Active Lead'}
                  </span>
                </td>
                <td className="px-6 py-6 text-right font-medium">
                   {company.nextInteractionAt ? (
                    <div className="flex flex-col items-end">
                      <span className={`text-sm font-bold ${
                        company.nextInteractionAt && 'toDate' in company.nextInteractionAt && company.nextInteractionAt.toDate() < new Date() ? 'text-red-600' : 'text-slate-700'
                      }`}>
                        {company.nextInteractionAt && 'toDate' in company.nextInteractionAt ? format(company.nextInteractionAt.toDate(), 'MMM d, yyyy') : 'Pending'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                         {company.nextInteractionAt && 'toDate' in company.nextInteractionAt ? formatDistanceToNow(company.nextInteractionAt.toDate(), { addSuffix: true }) : ''}
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </td>
                <td className="px-6 py-6 text-right">
                  <div className="flex justify-end items-center gap-1">
                    {[
                      { id: 'email', icon: Mail, color: 'sky' },
                      { id: 'phone', icon: Phone, color: 'emerald' },
                      { id: 'site_visit', icon: MapPin, color: 'amber' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onLogInteraction(company, opt.id as any);
                        }}
                        className={`p-2 rounded-xl transition-all opacity-0 group-hover:opacity-100 hover:scale-110 active:scale-95 ${
                          company.nextInteractionType === opt.id 
                            ? `text-${opt.color}-600 bg-${opt.color}-50` 
                            : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
                        }`}
                        title={`Schedule Next ${opt.id === 'site_visit' ? 'Visit' : opt.id}`}
                      >
                        <opt.icon size={18} />
                      </button>
                    ))}
                    <div className="w-px h-8 bg-slate-100 mx-1 opacity-0 group-hover:opacity-100" />
                    {profile?.role === 'admin' || profile?.role === 'branch_manager' && (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCompany(company);
                        }}
                        className="p-2 rounded-xl text-red-400 hover:text-red-600 hover:bg-red-50 transition-all opacity-0 group-hover:opacity-100"
                        title="Delete Company"
                      >
                        <Trash2 size={20} />
                      </button>
                    )}
                    <button 
                      onClick={() => onSelectCompany(company)}
                      className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all opacity-0 group-hover:opacity-100"
                      title="View Details"
                    >
                      <ChevronRight size={20} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AnimatePresence>
        {isAdding && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl"
            >
              <h3 className="text-2xl font-bold text-slate-900 mb-6">Register New Company</h3>
              <form onSubmit={handleAddCompany} className="space-y-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Legal Business Name</label>
                  <input 
                    type="text" 
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Initial Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as any)}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  >
                    <option value="Active Lead">Active Lead</option>
                    <option value="Customer">Customer</option>
                    <option value="Dormant">Dormant</option>
                  </select>
                </div>
                <div className="flex gap-4">
                  <button 
                    type="button"
                    onClick={() => setIsAdding(false)}
                    className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-4 py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-100"
                  >
                    Create
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const CompanyDetail = ({ 
  company: initialCompany, 
  onBack,
  onLogInteraction,
  users
}: { 
  company: Company, 
  onBack: () => void,
  onLogInteraction: (c: Company, type?: Interaction['type']) => void,
  users: Record<string, UserProfile>
}) => {
  const { profile } = useAuth();
  const [company, setCompany] = useState<Company>(initialCompany);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [activeTab, setActiveTab] = useState<'contacts' | 'notes' | 'interactions'>('interactions');
  
  const [isAddingContact, setIsAddingContact] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [contactForm, setContactForm] = useState({ firstName: '', lastName: '', title: '', email: '', phone: '' });
  
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [noteContent, setNoteContent] = useState('');

  const unifiedTimeline: TimelineItem[] = [
    ...interactions.map(i => ({ 
      id: i.id, 
      type: i.type, 
      date: i.date ? i.date.toDate() : new Date(), 
      summary: i.summary, 
      agentId: i.agentId 
    } as TimelineItem)),
    ...notes.map(n => ({ 
      id: n.id, 
      type: 'note' as const, 
      date: n.createdAt ? n.createdAt.toDate() : new Date(), 
      content: n.content, 
      authorId: n.authorId 
    } as TimelineItem))
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  useEffect(() => {
    const compRef = doc(db, 'companies', initialCompany.id);
    const cQ = query(collection(db, 'companies', initialCompany.id, 'contacts'));
    const nQ = query(collection(db, 'companies', initialCompany.id, 'notes'), orderBy('createdAt', 'desc'));
    const iQ = query(collection(db, 'companies', initialCompany.id, 'interactions'), orderBy('date', 'desc'));

    const unsubs = [
      onSnapshot(compRef, (snap) => {
        if (snap.exists()) {
          setCompany({ id: snap.id, ...snap.data() } as Company);
        }
      }, (error) => handleFirestoreError(error, OperationType.GET, `companies/${initialCompany.id}`)),
      onSnapshot(cQ, (snap) => setContacts(snap.docs.map(d => ({ id: d.id, ...d.data() } as Contact))), (error) => handleFirestoreError(error, OperationType.LIST, `companies/${initialCompany.id}/contacts`)),
      onSnapshot(nQ, (snap) => setNotes(snap.docs.map(d => ({ id: d.id, ...d.data() } as Note))), (error) => handleFirestoreError(error, OperationType.LIST, `companies/${initialCompany.id}/notes`)),
      onSnapshot(iQ, (snap) => setInteractions(snap.docs.map(d => ({ id: d.id, ...d.data() } as Interaction))), (error) => handleFirestoreError(error, OperationType.LIST, `companies/${initialCompany.id}/interactions`)),
    ];

    return () => unsubs.forEach(u => u());
  }, [initialCompany.id]);

  const handleUpdateStatus = async (status: Company['status']) => {
    await updateDoc(doc(db, 'companies', company.id), {
      status,
      updatedAt: serverTimestamp()
    });
  };

  const handleAssign = async () => {
    if (!profile) return;
    await updateDoc(doc(db, 'companies', company.id), {
      assignedAgentId: profile.uid,
      updatedAt: serverTimestamp()
    });
  };

  const handleUnassign = async () => {
    if (profile?.role !== 'admin' && profile?.role !== 'branch_manager') return;
    await updateDoc(doc(db, 'companies', company.id), {
      assignedAgentId: null,
      updatedAt: serverTimestamp()
    });
  };

  const handleReassign = async (agentId: string) => {
    if (profile?.role !== 'admin' && profile?.role !== 'branch_manager') return;
    await updateDoc(doc(db, 'companies', company.id), {
      assignedAgentId: agentId,
      updatedAt: serverTimestamp()
    });
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingContact) {
      await updateDoc(doc(db, 'companies', company.id, 'contacts', editingContact.id), {
        ...contactForm,
        updatedAt: serverTimestamp()
      });
    } else {
      await addDoc(collection(db, 'companies', company.id, 'contacts'), {
        ...contactForm,
        createdAt: serverTimestamp()
      });
    }
    setIsAddingContact(false);
    setEditingContact(null);
    setContactForm({ firstName: '', lastName: '', title: '', email: '', phone: '' });
  };

  const handleDeleteContact = async (id: string) => {
    if (!confirm('Are you sure you want to remove this contact?')) return;
    await deleteDoc(doc(db, 'companies', company.id, 'contacts', id));
  };

  const handleEditContact = (contact: Contact) => {
    setEditingContact(contact);
    setContactForm({
      firstName: contact.firstName,
      lastName: contact.lastName,
      title: contact.title || '',
      email: contact.email || '',
      phone: contact.phone || ''
    });
    setIsAddingContact(true);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    await addDoc(collection(db, 'companies', company.id, 'notes'), {
      content: noteContent,
      authorId: profile?.uid,
      createdAt: serverTimestamp()
    });
    setIsAddingNote(false);
    setNoteContent('');
    setActiveTab('notes');
  };

  const isAssigned = company.assignedAgentId === profile?.uid;
  const isAdmin = profile?.role === 'admin' || profile?.role === 'branch_manager';

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <button 
        onClick={onBack}
        className="flex items-center gap-2 text-slate-500 font-bold hover:text-indigo-600 transition-colors group"
      >
        <ArrowRight className="rotate-180 group-hover:-translate-x-1 transition-transform" size={18} />
        Back to Portfolio
      </button>

      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
             <div className="bg-indigo-600 text-white p-3 rounded-2xl shadow-lg shadow-indigo-100">
               <Building2 size={32} />
             </div>
             <h2 className="text-4xl font-bold text-slate-900 tracking-tight">{company.name}</h2>
          </div>
          
          <div className="flex flex-wrap gap-4">
            <div className="bg-white border border-slate-200 px-4 py-2 rounded-xl flex items-center gap-3">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none">Status</span>
              <select 
                value={company.status || 'Active Lead'} 
                onChange={(e) => handleUpdateStatus(e.target.value as any)}
                className={`text-sm font-bold bg-transparent border-none p-0 focus:ring-0 cursor-pointer ${
                  company.status === 'Customer' ? 'text-emerald-600' : 
                  company.status === 'Active Lead' ? 'text-indigo-600' :
                  'text-slate-500'
                }`}
              >
                <option value="Active Lead">Active Lead</option>
                <option value="Customer">Customer</option>
                <option value="Dormant">Dormant</option>
              </select>
            </div>
            <div className="bg-white border border-slate-200 px-4 py-2 rounded-xl flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Last Contact</span>
              <span className="font-bold text-slate-700">
                {company.lastInteractionAt ? format(company.lastInteractionAt.toDate(), 'MMM d') : 'Never'}
              </span>
            </div>
            <div className="bg-white border border-slate-200 px-4 py-2 rounded-xl flex items-center gap-4">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">Next Step</span>
                <div className="flex items-center gap-2">
                  {company.nextInteractionType && (
                    <div className="text-indigo-600">
                      {company.nextInteractionType === 'email' ? <Mail size={14}/> :
                       company.nextInteractionType === 'phone' ? <Phone size={14}/> :
                       <MapPin size={14}/>}
                    </div>
                  )}
                  <span className="font-bold text-indigo-600 text-sm whitespace-nowrap">
                    {company.nextInteractionAt ? format(company.nextInteractionAt.toDate(), 'MMM d') : 'Unscheduled'}
                  </span>
                </div>
              </div>
              <div className="flex gap-1 border-l border-slate-100 pl-4">
                {[
                  { id: 'email', icon: Mail, color: 'sky' },
                  { id: 'phone', icon: Phone, color: 'emerald' },
                  { id: 'site_visit', icon: MapPin, color: 'amber' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onLogInteraction(company, opt.id as any)}
                    className={`p-2 rounded-lg border transition-all hover:scale-110 active:scale-95 ${
                      company.nextInteractionType === opt.id 
                        ? `border-${opt.color}-200 bg-${opt.color}-50 text-${opt.color}-600 shadow-sm` 
                        : 'border-slate-50 bg-slate-50 text-slate-400 hover:border-slate-200'
                    }`}
                    title={`Schedule Next ${opt.id === 'site_visit' ? 'Visit' : opt.id}`}
                  >
                    <opt.icon size={16} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!company.assignedAgentId ? (
            <div className="flex items-center gap-2">
              <button 
                onClick={handleAssign}
                className="flex items-center gap-2 bg-indigo-600 text-white px-8 py-4 rounded-2xl font-bold shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all active:scale-95"
              >
                <UserPlus size={20} />
                Claim Account
              </button>
              
              {isAdmin && (
                <div className="relative group">
                  <select 
                    onChange={(e) => handleReassign(e.target.value)}
                    value=""
                    className="appearance-none bg-slate-100 border-none px-6 py-4 rounded-2xl font-bold text-slate-600 pr-10 cursor-pointer hover:bg-slate-200 transition-all"
                  >
                    <option value="" disabled>Assign to Agent...</option>
                    {Object.entries(users)
                      .filter(([_, u]) => u.role !== 'guest')
                      .map(([id, u]) => (
                        <option key={id} value={id}>{u.displayName}</option>
                      ))
                    }
                  </select>
                  <ChevronRight size={16} className="absolute right-4 top-1/2 -translate-y-1/2 rotate-90 text-slate-400 pointer-events-none" />
                </div>
              )}
            </div>
          ) : (
             <div className="flex items-center gap-3">
               <div className="bg-slate-100 px-4 py-3 rounded-xl flex items-center gap-2 border border-slate-200">
                 <UserCircle2 size={16} className="text-slate-400" />
                 <div className="text-left">
                   <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">Managed By</p>
                   <p className="text-sm font-bold text-slate-700">{users[company.assignedAgentId]?.displayName || 'Unknown Agent'}</p>
                 </div>
               </div>
               
               {isAdmin && (
                 <div className="flex gap-2">
                   <button 
                     onClick={handleUnassign}
                     className="flex items-center gap-2 bg-white border border-red-200 text-red-600 px-6 py-4 rounded-2xl font-bold hover:bg-red-50 transition-all active:scale-95"
                     title="Unassign Agent"
                   >
                     <LogOut size={18} />
                     Unassign
                   </button>
                   
                   <div className="relative group">
                    <select 
                      onChange={(e) => handleReassign(e.target.value)}
                      value={company.assignedAgentId}
                      className="appearance-none bg-indigo-50 border-none px-6 py-4 rounded-2xl font-bold text-indigo-600 pr-10 cursor-pointer hover:bg-indigo-100 transition-all"
                    >
                      {Object.entries(users)
                        .filter(([_, u]) => u.role !== 'guest')
                        .map(([id, u]) => (
                          <option key={id} value={id}>{u.displayName}</option>
                        ))
                      }
                    </select>
                    <ChevronRight size={16} className="absolute right-4 top-1/2 -translate-y-1/2 rotate-90 text-indigo-400 pointer-events-none" />
                  </div>
                 </div>
               )}
             </div>
          )}
        </div>
      </header>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden min-h-[500px] flex flex-col">
        <div className="flex border-b border-slate-100 px-6 bg-slate-50/50">
          {[
            { id: 'interactions', label: 'Timeline', icon: ClipboardList },
            { id: 'contacts', label: 'Contacts', icon: Users },
            { id: 'notes', label: 'Internal Notes', icon: FileText },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-8 py-5 flex items-center gap-2 font-bold text-sm transition-all relative ${
                activeTab === tab.id ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <tab.icon size={18} />
              {tab.label}
              {activeTab === tab.id && (
                <motion.div layoutId="tab-underline" className="absolute bottom-0 left-0 right-0 h-1 bg-indigo-600 rounded-t-full" />
              )}
            </button>
          ))}
        </div>

        <div className="p-8 flex-1">
          {activeTab === 'interactions' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center mb-8">
                <h3 className="text-xl font-bold text-slate-900">Account Timeline</h3>
                {profile && (
                  <button 
                    onClick={() => onLogInteraction(company)}
                    className="bg-indigo-50 text-indigo-600 px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-indigo-100 transition-all"
                  >
                    Log Activity
                  </button>
                )}
              </div>
              
              <div className="relative pl-8 space-y-12 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-100">
                {unifiedTimeline.map((item) => (
                  <div key={item.id} className="relative">
                    <div className={`absolute -left-[41px] top-1 w-6 h-6 rounded-full border-4 border-white shadow-sm flex items-center justify-center text-white z-10 ${
                      item.type === 'note' ? 'bg-amber-500' : 'bg-indigo-600'
                    }`}>
                       {item.type === 'phone' ? <Phone size={10} /> : 
                        item.type === 'email' ? <Mail size={10} /> : 
                        item.type === 'site_visit' ? <MapPin size={10} /> : 
                        <FileText size={10} />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-bold uppercase tracking-widest mb-1">
                        {format(item.date, 'MMMM d, yyyy • h:mm a')}
                      </div>
                      <h4 className="text-lg font-bold text-slate-900 capitalize mb-1">
                        {item.type === 'note' ? 'Internal Note' : 
                         item.type === 'phone' ? 'Phone Call' :
                         item.type === 'site_visit' ? 'Visit' :
                         'Email'} Interaction
                      </h4>
                      <p className="text-slate-600 leading-relaxed max-w-2xl">
                        {item.type === 'note' ? item.content : item.summary}
                      </p>
                    </div>
                  </div>
                ))}
                {unifiedTimeline.length === 0 && (
                  <div className="text-center py-12 text-slate-400">No activity or notes logged yet.</div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'contacts' && (
             <div className="space-y-6">
               <div className="flex justify-between items-center mb-8">
                 <h3 className="text-xl font-bold text-slate-900">Affiliated Contacts</h3>
                 {profile && (
                   <button 
                     onClick={() => setIsAddingContact(true)}
                     className="bg-indigo-50 text-indigo-600 px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-indigo-100 transition-all"
                   >
                     Add Contact
                   </button>
                 )}
               </div>
               
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                 {contacts.map(contact => (
                   <div key={contact.id} className="p-6 bg-slate-50/50 rounded-2xl border border-slate-100 space-y-4 hover:border-slate-200 transition-colors">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-bold text-lg text-slate-900">{contact.firstName} {contact.lastName}</h4>
                          <p className="text-indigo-600 font-semibold text-sm">{contact.title}</p>
                        </div>
                        {profile && (
                          <div className="flex gap-2">
                             <button onClick={() => handleEditContact(contact)} className="text-slate-400 hover:text-indigo-600 p-1" title="Edit Contact"><FileText size={16}/></button>
                             <button onClick={() => handleDeleteContact(contact.id)} className="text-slate-400 hover:text-red-600 p-1" title="Delete Contact"><Trash2 size={16}/></button>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 text-slate-600 text-sm">
                          <Mail size={16} /> {contact.email}
                        </div>
                        {contact.phone && (
                          <div className="flex items-center gap-3 text-slate-600 text-sm">
                            <Phone size={16} /> {contact.phone}
                          </div>
                        )}
                      </div>
                   </div>
                 ))}
                 {contacts.length === 0 && (
                   <div className="col-span-full py-12 text-center text-slate-400">No contacts added yet.</div>
                 )}
               </div>
             </div>
          )}

          {activeTab === 'notes' && (
             <div className="space-y-6">
               <div className="flex justify-between items-center mb-8">
                 <h3 className="text-xl font-bold text-slate-900">Intelligence & Notes</h3>
                 {profile && (
                   <button 
                     onClick={() => setIsAddingNote(true)}
                     className="bg-indigo-50 text-indigo-600 px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-indigo-100 transition-all"
                   >
                     New Note
                   </button>
                 )}
               </div>
               
               <div className="space-y-6">
                 {notes.map(note => (
                   <div key={note.id} className="p-6 bg-white border border-slate-100 rounded-3xl shadow-sm space-y-3">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center">
                          <UserCircle2 size={14} className="text-slate-400" />
                        </div>
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                          {note.createdAt && 'toDate' in note.createdAt ? format(note.createdAt.toDate(), 'MMM d, yyyy') : 'Just now'}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{note.content}</p>
                   </div>
                 ))}
                 {notes.length === 0 && (
                   <div className="py-12 text-center text-slate-400">No internal notes shared yet.</div>
                 )}
               </div>
             </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <AnimatePresence>

        {isAddingContact && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-6">
              <h3 className="text-2xl font-bold text-slate-900">{editingContact ? 'Edit Contact' : 'New Affiliate Contact'}</h3>
              <form onSubmit={handleAddContact} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div><label className="text-xs font-bold text-slate-500 uppercase">First Name</label><input type="text" className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none" required value={contactForm.firstName} onChange={e => setContactForm({...contactForm, firstName: e.target.value})} /></div>
                  <div><label className="text-xs font-bold text-slate-500 uppercase">Last Name</label><input type="text" className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none" required value={contactForm.lastName} onChange={e => setContactForm({...contactForm, lastName: e.target.value})} /></div>
                </div>
                <div><label className="text-xs font-bold text-slate-500 uppercase">Professional Title</label><input type="text" className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none" required value={contactForm.title} onChange={e => setContactForm({...contactForm, title: e.target.value})} /></div>
                <div><label className="text-xs font-bold text-slate-500 uppercase">Email Address</label><input type="email" className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none" required value={contactForm.email} onChange={e => setContactForm({...contactForm, email: e.target.value})} /></div>
                <div><label className="text-xs font-bold text-slate-500 uppercase">Phone Number</label><input type="tel" className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none" value={contactForm.phone} onChange={e => setContactForm({...contactForm, phone: e.target.value})} /></div>
                <div className="flex gap-4 mt-6">
                  <button type="button" onClick={() => { setIsAddingContact(false); setEditingContact(null); }} className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-bold text-slate-600">Cancel</button>
                  <button type="submit" className="flex-1 px-4 py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700">{editingContact ? 'Update' : 'Save'}</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {isAddingNote && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-6">
               <h3 className="text-2xl font-bold text-slate-900">Add Account Intelligence</h3>
               <form onSubmit={handleAddNote} className="space-y-6">
                <textarea 
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 outline-none h-48"
                  placeholder="Shared notes for legal team, project status, or critical intel..."
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  autoFocus
                />
                <div className="flex gap-4">
                  <button type="button" onClick={() => setIsAddingNote(false)} className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-bold text-slate-600">Cancel</button>
                  <button type="submit" className="flex-1 px-4 py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700">Commit Note</button>
                </div>
               </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const UserManagement = () => {
  const [team, setTeam] = useState<any[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snapshot) => {
      setTeam(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'users'));
  }, []);

  const handleUpdateRole = async (userId: string, newRole: string) => {
    setUpdatingId(userId);
    try {
      await updateDoc(doc(db, 'users', userId), {
        role: newRole,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleStatus = async (userId: string, currentStatus: boolean) => {
    setUpdatingId(userId);
    try {
      await updateDoc(doc(db, 'users', userId), {
        isActive: !currentStatus,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Team Management</h2>
          <p className="text-slate-500">Manage access and account roles for agents.</p>
        </div>
        <div className="bg-amber-50 border border-amber-100 rounded-2xl px-4 py-3 flex items-center gap-3">
          <div className="p-2 bg-amber-500 rounded-lg">
            <Users className="text-white w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-amber-600 uppercase tracking-widest leading-none mb-1">Total Team Size</p>
            <p className="text-xl font-bold text-amber-900 leading-none">{team.length}</p>
          </div>
        </div>
      </header>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full">
          <thead className="bg-slate-50 border-b border-slate-100 text-left">
              <tr>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-left">Agent</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-left">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-left">Role</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-left">Email</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-500 uppercase tracking-widest text-left">Registered At</th>
              </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {team.map(member => (
              <tr key={member.id} className="group hover:bg-slate-50/50 transition-colors">
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold ring-2 ring-white">
                      {member.displayName?.charAt(0) || <UserCircle2 size={16}/>}
                    </div>
                    <div>
                      <span className="font-bold text-slate-900 block">{member.displayName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">UID: {member.id.substring(0, 8)}...</span>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <button
                    onClick={() => handleToggleStatus(member.id, member.isActive !== false)}
                    disabled={updatingId === member.id}
                    className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${
                      member.isActive !== false 
                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' 
                        : 'bg-red-100 text-red-600 hover:bg-red-200'
                    }`}
                  >
                    {member.isActive !== false ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-6 py-5">
                  <div className="relative inline-flex items-center">
                    <select
                      value={member.role}
                      onChange={(e) => handleUpdateRole(member.id, e.target.value)}
                      disabled={updatingId === member.id}
                      className={`appearance-none pl-3 pr-8 py-1.5 rounded-xl text-xs font-bold uppercase transition-all
                        ${(member.role === 'admin' || member.role === 'branch_manager') 
                          ? 'bg-purple-100 text-purple-700 hover:bg-purple-200' 
                          : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                        }
                        ${updatingId === member.id ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
                      `}
                    >
                      <option value="agent">Agent</option>
                      <option value="branch_manager">Branch Manager</option>
                      <option value="admin">Admin</option>
                      <option value="guest">Guest</option>
                    </select>
                    <div className="absolute right-2 pointer-events-none text-current opacity-60">
                      {updatingId === member.id ? (
                        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, ease: "linear" }}>
                          <Clock size={12} />
                        </motion.div>
                      ) : (
                        <ChevronRight size={12} className="rotate-90" />
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5 text-slate-600 text-sm font-medium">{member.email}</td>
                <td className="px-6 py-5">
                  <div className="flex flex-col text-left">
                    <span className="text-sm text-slate-500">
                      {member.createdAt?.toDate() ? format(member.createdAt.toDate(), 'MMM d, yyyy') : 'N/A'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {member.createdAt?.toDate() ? formatDistanceToNow(member.createdAt.toDate(), { addSuffix: true }) : ''}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-slate-900 rounded-3xl p-6 text-white overflow-hidden relative">
          <div className="relative z-10 space-y-4">
            <h4 className="text-xl font-bold">Role Definitions</h4>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-purple-500 rounded-lg mt-1">
                  <CheckCircle2 size={12} />
                </div>
                <div>
                  <p className="font-bold text-sm">Admin / Branch Manager</p>
                  <p className="text-xs text-slate-400">Full access to company data, user management, and system deletions.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-indigo-500 rounded-lg mt-1">
                  <CheckCircle2 size={12} />
                </div>
                <div>
                  <p className="font-bold text-sm">Agent</p>
                  <p className="text-xs text-slate-400">Can manage assigned companies, log interactions, and add contacts/notes.</p>
                </div>
              </div>
            </div>
          </div>
          <Users className="absolute -bottom-10 -right-10 w-48 h-48 text-white/5 rotate-12" />
        </div>

        <div className="bg-indigo-600 rounded-3xl p-6 text-white">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-xl">
                <Mail size={20} />
              </div>
              <h4 className="text-xl font-bold">Invite New Agent</h4>
            </div>
            <p className="text-sm text-indigo-100">Agents are automatically added to the system when they sign in with their company email for the first time.</p>
            <button className="w-full bg-white text-indigo-600 font-bold py-3 rounded-2xl hover:bg-indigo-50 transition-colors shadow-lg shadow-indigo-900/20">
              Copy Invite Link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Login = () => {
  const { signIn } = useAuth();
  return (
    <div className="h-screen bg-slate-950 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full text-center space-y-8"
      >
        <div className="flex justify-center">
           <div className="bg-indigo-600 p-4 rounded-3xl shadow-2xl shadow-indigo-500/20">
             <Building2 className="text-white w-12 h-12" />
           </div>
        </div>
        <div className="space-y-2">
          <h2 className="text-4xl font-bold text-white tracking-tight">CLDC INC. CRM</h2>
          <p className="text-slate-400">Enterprise Asset & Relationship Management</p>
        </div>
        
        <div className="bg-slate-900/50 p-8 rounded-3xl border border-slate-800 space-y-6">
          <p className="text-sm text-slate-400 leading-relaxed">
            Welcome to CLDC INC. CRM. If you don't have an account yet, 
            signing in with your corporate Google account will automatically 
            initialize your agent profile.
          </p>
          <button 
            onClick={signIn}
            className="w-full flex items-center justify-center gap-3 bg-white text-slate-900 px-8 py-5 rounded-2xl font-bold hover:bg-slate-100 transition-all transform active:scale-95 shadow-xl"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="Google" />
            Continue to Dashboard
          </button>
        </div>
        
        <p className="text-xs text-slate-600 uppercase tracking-widest font-bold">
          Authorized Personnel Only
        </p>
      </motion.div>
    </div>
  );
};

export default function App() {
  const { user, profile, loading } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [users, setUsers] = useState<Record<string, UserProfile>>({});

  // Interaction Modal State
  const [isAddingInteraction, setIsAddingInteraction] = useState(false);
  const [interactionCompany, setInteractionCompany] = useState<Company | null>(null);
  const [interactionForm, setInteractionForm] = useState({ 
    type: 'email' as Interaction['type'], 
    summary: '', 
    nextAction: '',
    nextActionType: 'email' as Interaction['type']
  });

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users'));
    return onSnapshot(q, (snapshot) => {
      const userMap: Record<string, UserProfile> = {};
      snapshot.docs.forEach(doc => {
        userMap[doc.id] = { uid: doc.id, ...doc.data() } as UserProfile;
      });
      setUsers(userMap);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'users'));
  }, [user]);

  const handleOpenInteraction = (company: Company, type: Interaction['type'] = 'email') => {
    setInteractionCompany(company);
    setInteractionForm({ 
      type, 
      summary: '', 
      nextAction: '',
      nextActionType: 'email'
    });
    setIsAddingInteraction(true);
  };

  const handleAddInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interactionCompany || !user) return;
    
    try {
      await addDoc(collection(db, 'companies', interactionCompany.id, 'interactions'), {
        type: interactionForm.type,
        summary: interactionForm.summary,
        agentId: user.uid,
        date: serverTimestamp(),
        createdAt: serverTimestamp()
      });
      
      const updateData: any = {
        lastInteractionAt: serverTimestamp(),
        lastInteractionType: interactionForm.type,
        updatedAt: serverTimestamp()
      };
      
      if (interactionForm.nextAction) {
        updateData.nextInteractionAt = Timestamp.fromDate(new Date(interactionForm.nextAction));
        updateData.nextInteractionType = interactionForm.nextActionType;
      } else {
        updateData.nextInteractionAt = null;
        updateData.nextInteractionType = null;
      }
      
      await updateDoc(doc(db, 'companies', interactionCompany.id), updateData);
      setIsAddingInteraction(false);
      setInteractionCompany(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `companies/${interactionCompany.id}/interactions`);
    }
  };

  const handleDeleteCompany = async (company: Company) => {
    if (!profile || (profile.role !== 'admin' && profile.role !== 'branch_manager')) return;
    if (!confirm(`Are you sure you want to delete ${company.name}? This will remove all associated data.`)) return;

    try {
      // For a thorough cleanup, we'd need to delete subcollections too, 
      // but Firestore deleteDoc doesn't do that recursively for client side.
      // In a real app, we'd use a Cloud Function or batch deletion.
      // For now, we'll delete the main document as per basic requirement.
      await deleteDoc(doc(db, 'companies', company.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `companies/${company.id}`);
    }
  };

  if (loading) {
    return (
      <div className="h-screen bg-slate-950 flex items-center justify-center">
        <motion.div 
          animate={{ scale: [1, 1.1, 1], opacity: [0.5, 1, 0.5] }}
          transition={{ repeat: Infinity, duration: 2 }}
          className="bg-indigo-600 p-4 rounded-3xl"
        >
          <Building2 className="text-white w-8 h-8" />
        </motion.div>
      </div>
    );
  }

  if (!user) return <Login />;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      <Sidebar activeTab={activeTab} setActiveTab={(t) => { setActiveTab(t); setSelectedCompany(null); }} />
      <main className="flex-1 overflow-auto">
        <AnimatePresence mode="wait">
          {selectedCompany ? (
            <motion.div 
              key="detail"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <CompanyDetail 
                company={selectedCompany} 
                onBack={() => setSelectedCompany(null)} 
                onLogInteraction={handleOpenInteraction}
                users={users}
              />
            </motion.div>
          ) : activeTab === 'dashboard' ? (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Dashboard 
                onSelectCompany={setSelectedCompany} 
                onLogInteraction={handleOpenInteraction}
                onDeleteCompany={handleDeleteCompany}
                users={users}
              />
            </motion.div>
          ) : activeTab === 'users' ? (
            <motion.div 
              key="users"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <UserManagement />
            </motion.div>
          ) : (
            <motion.div 
              key="companies"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <CompanyList 
                onSelectCompany={setSelectedCompany} 
                onLogInteraction={handleOpenInteraction}
                onDeleteCompany={handleDeleteCompany}
                users={users}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Lifted Interaction Modal */}
      <AnimatePresence>
        {isAddingInteraction && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-left">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-6">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-2xl font-bold text-slate-900">Log Interaction</h3>
                  <p className="text-sm text-slate-500 mt-1">{interactionCompany?.name}</p>
                </div>
                <button 
                  onClick={() => setIsAddingInteraction(false)}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-colors text-slate-400"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleAddInteraction} className="space-y-6 text-left">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Method</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'email', label: 'Email', icon: Mail },
                      { id: 'phone', label: 'Phone', icon: Phone },
                      { id: 'site_visit', label: 'Visit', icon: MapPin },
                    ].map((type) => (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => setInteractionForm({ ...interactionForm, type: type.id as any })}
                        className={`flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border-2 transition-all ${
                          interactionForm.type === type.id 
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-600' 
                            : 'border-slate-100 hover:border-slate-200 text-slate-500'
                        }`}
                      >
                        <type.icon size={20} />
                        <span className="text-[10px] font-bold uppercase tracking-tight">{type.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Action Summary</label>
                  <textarea 
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none min-h-[100px] resize-none"
                    placeholder="Briefly describe the outcome..."
                    required
                    value={interactionForm.summary}
                    onChange={(e) => setInteractionForm({ ...interactionForm, summary: e.target.value })}
                  />
                </div>
                <div className="pt-4 border-t border-slate-100">
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Schedule Next Action (Optional)</label>
                  <div className="space-y-4">
                    <input 
                      type="datetime-local" 
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                      value={interactionForm.nextAction}
                      onChange={(e) => setInteractionForm({ ...interactionForm, nextAction: e.target.value })}
                    />
                    
                    {interactionForm.nextAction && (
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 mb-2 uppercase tracking-widest">Action Type</span>
                        <div className="flex gap-2">
                          {[
                            { id: 'email', label: 'Email', icon: Mail },
                            { id: 'phone', label: 'Call', icon: Phone },
                            { id: 'site_visit', label: 'Visit', icon: MapPin },
                          ].map((type) => (
                            <button
                              key={type.id}
                              type="button"
                              onClick={() => setInteractionForm({ ...interactionForm, nextActionType: type.id as any })}
                              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 transition-all ${
                                interactionForm.nextActionType === type.id 
                                  ? 'border-indigo-600 bg-indigo-50 text-indigo-600 font-bold' 
                                  : 'border-slate-100 text-slate-400'
                              }`}
                            >
                              <type.icon size={14} />
                              <span className="text-[10px] uppercase">{type.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex gap-4">
                  <button 
                    type="button"
                    onClick={() => setIsAddingInteraction(false)}
                    className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-4 py-3 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-100"
                  >
                    Save Log
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
