'use client';

import { useState, useEffect } from 'react';
import { X, Mail } from 'lucide-react';

interface EmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEmailSubmit: (email: string) => Promise<void>;
  loading?: boolean;
}

export default function EmailModal({ isOpen, onClose, onEmailSubmit, loading = false }: EmailModalProps) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Reset form when modal opens
      setEmail('');
      setError('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Please enter your email address');
      return;
    }

    if (!validateEmail(email)) {
      setError('Please enter a valid email address');
      return;
    }

    setIsSubmitting(true);
    try {
      await onEmailSubmit(email.trim());
      // Don't close modal here - let parent handle it after successful save
    } catch (err: any) {
      setError(err.message || 'Failed to save email. Please try again.');
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 backdrop-blur-sm"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
        onClick={onClose}
      />
      
      {/* Modal */}
      <div 
        className="relative w-full max-w-md border rounded-xl shadow-2xl p-6 transition-colors"
        style={{ 
          backgroundColor: 'rgba(255, 255, 255, 0.95)', 
          borderColor: 'rgba(0, 0, 0, 0.1)',
          backdropFilter: 'blur(20px)',
        }}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg hover:bg-gray-100 transition-colors"
          style={{ color: '#6b7280' }}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Content */}
        <div className="flex flex-col items-center mb-6">
          <div className="w-16 h-16 rounded-full bg-[#4DB64F] bg-opacity-10 flex items-center justify-center mb-4">
            <Mail className="w-8 h-8" style={{ color: '#4DB64F' }} />
          </div>
          <h2 
            className="text-2xl font-semibold mb-2"
            style={{ color: '#1f2937' }}
          >
            Save Your Cart
          </h2>
          <p 
            className="text-sm text-center"
            style={{ color: '#6b7280' }}
          >
            Enter your email to save your cart and receive updates about your order
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label 
              className="block text-sm font-medium mb-2"
              style={{ color: '#6b7280' }}
            >
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError('');
              }}
              className="w-full px-4 py-3 border rounded-lg focus:outline-none focus:border-[#4DB64F] transition-colors"
              style={{ 
                backgroundColor: '#ffffff', 
                borderColor: error ? '#ef4444' : '#d1d5db',
                color: '#1f2937'
              }}
              placeholder="Enter your email address"
              required
              disabled={isSubmitting || loading}
            />
          </div>

          {error && (
            <div 
              className="border rounded-lg px-4 py-3 transition-colors"
              style={{ 
                backgroundColor: 'rgba(239, 68, 68, 0.2)', 
                borderColor: 'rgba(239, 68, 68, 0.5)',
                color: '#fca5a5'
              }}
            >
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || loading}
              className="flex-1 px-4 py-3 border rounded-lg transition-all duration-200 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ 
                backgroundColor: '#ffffff', 
                borderColor: '#d1d5db',
                color: '#1f2937'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || loading || !email.trim()}
              className="flex-1 px-6 py-3 bg-[#4DB64F] text-white rounded-lg hover:bg-[#45a049] disabled:opacity-50 disabled:cursor-not-allowed font-semibold transition-all duration-200 shadow-md hover:shadow-lg active:scale-[0.98]"
            >
              {isSubmitting || loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  Saving...
                </span>
              ) : (
                'Save Cart'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}














