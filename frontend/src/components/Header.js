import React from 'react';
import { FaSignOutAlt, FaUser } from 'react-icons/fa';
import { Link } from 'react-router-dom';
import { SITE_NAME } from '../constants/site';
import BrandLogo from './BrandLogo';

const Header = ({ user, onLogout }) => {
  return (
    <header className="bg-white shadow-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to="/workspaces" className="flex items-center gap-2" style={{ textDecoration: 'none' }}>
            <BrandLogo size={28} />
            <h1 className="text-xl font-bold text-gray-900" style={{ margin: 0 }}>{SITE_NAME}</h1>
          </Link>
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <FaUser className="text-gray-400" />
              <span className="text-sm text-gray-700">{user?.name || 'User'}</span>
            </div>
            <button
              onClick={onLogout}
              className="flex items-center space-x-2 px-3 py-2 text-sm text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
            >
              <FaSignOutAlt />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;