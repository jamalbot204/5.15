import React, { useState } from 'react';
import BaseModal from '../common/BaseModal.tsx';
import { ServerIcon, CheckIcon, PencilIcon, TrashIcon } from '../common/Icons.tsx';
import { useExternalModelsStore } from '../../store/useExternalModelsStore.ts';
import { useSettingsUI } from '../../store/ui/useSettingsUI.ts';
import { useTranslation } from '../../hooks/useTranslation.ts';
import { ExternalModel } from '../../types/settings.ts';

const ExternalModelsModal: React.FC = () => {
  const { t } = useTranslation();
  const { isExternalModelsModalOpen, closeExternalModelsModal } = useSettingsUI();
  const { models, activeModelId, addModel, updateModel, deleteModel, setActiveModel } = useExternalModelsStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [modelId, setModelId] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');

  const handleEdit = (model: ExternalModel) => {
    setEditingId(model.id);
    setDisplayName(model.displayName);
    setModelId(model.modelId);
    setBaseUrl(model.baseUrl);
    setApiKey(model.apiKey);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setDisplayName('');
    setModelId('');
    setBaseUrl('');
    setApiKey('');
  };

  const handleSave = async () => {
    if (!displayName || !modelId || !baseUrl) return;

    if (editingId) {
      await updateModel(editingId, { displayName, modelId, baseUrl, apiKey });
    } else {
      await addModel({
        id: crypto.randomUUID(),
        displayName,
        modelId,
        baseUrl,
        apiKey,
      });
    }
    handleCancelEdit();
  };

  return (
    <BaseModal
      isOpen={isExternalModelsModalOpen}
      onClose={closeExternalModelsModal}
      title={t.externalModels}
      icon={<ServerIcon className="w-5 h-5 text-cyan-400" />}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Top Section (List) */}
        <div className="space-y-3 max-h-60 overflow-y-auto pr-2">
          {models.length === 0 ? (
            <div className="text-sm text-gray-400 italic text-center py-4">
              No external models configured.
            </div>
          ) : (
            models.map(model => (
              <div 
                key={model.id} 
                className={`p-3 rounded-xl border flex items-center justify-between transition-colors ${
                  model.id === activeModelId 
                    ? 'border-cyan-500/50 bg-cyan-500/10' 
                    : 'border-white/10 bg-black/20 hover:bg-black/40'
                }`}
              >
                <div>
                  <div className="font-medium text-gray-200 flex items-center gap-2">
                    {model.displayName}
                    {model.id === activeModelId && (
                      <span className="text-[10px] uppercase tracking-wider bg-cyan-500/20 text-cyan-400 px-2 py-0.5 rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 mt-1 truncate max-w-[200px] sm:max-w-xs">
                    {model.baseUrl}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {model.id !== activeModelId && (
                    <button 
                      onClick={() => setActiveModel(model.id)}
                      className="p-1.5 text-gray-400 hover:text-cyan-400 hover:bg-cyan-400/10 rounded-lg transition-colors"
                      title="Set Active"
                    >
                      <CheckIcon className="w-4 h-4" />
                    </button>
                  )}
                  <button 
                    onClick={() => handleEdit(model)}
                    className="p-1.5 text-gray-400 hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition-colors"
                    title={t.edit}
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button 
                    onClick={() => deleteModel(model.id)}
                    className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                    title={t.delete}
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="h-px bg-white/10" />

        {/* Bottom Section (Form) */}
        <div className="space-y-4 bg-black/20 p-4 rounded-xl border border-white/5">
          <h3 className="text-sm font-medium text-gray-300">
            {editingId ? t.editModel : t.addModel}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-gray-400">{t.displayName}</label>
              <input 
                type="text" 
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-cyan-500/50"
                placeholder="e.g., Local LM Studio"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-gray-400">{t.modelId}</label>
              <input 
                type="text" 
                value={modelId}
                onChange={e => setModelId(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-cyan-500/50"
                placeholder="e.g., llama-3-8b"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-gray-400">{t.baseUrl}</label>
              <input 
                type="text" 
                value={baseUrl}
                onChange={e => setBaseUrl(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-cyan-500/50"
                placeholder="e.g., http://localhost:1234/v1"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-gray-400">{t.apiKey} (Optional)</label>
              <input 
                type="password" 
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-cyan-500/50"
                placeholder="sk-..."
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            {editingId && (
              <button 
                onClick={handleCancelEdit}
                className="px-4 py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors"
              >
                {t.cancelEdit}
              </button>
            )}
            <button 
              onClick={handleSave}
              disabled={!displayName || !modelId || !baseUrl}
              className="px-4 py-2 text-sm bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded-lg hover:bg-cyan-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t.save}
            </button>
          </div>
        </div>
      </div>
    </BaseModal>
  );
};

export default ExternalModelsModal;
