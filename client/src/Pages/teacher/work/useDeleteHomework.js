import { api } from '../../../lib/api';
import { API_ENDPOINTS } from '../../../config/api';
import { usePortalUI } from '../../../components/portal/PortalUI';
import { announceChange } from '../modals/form';

/** Asks first, then deletes the homework for everyone it was set to. */
export default function useDeleteHomework(done) {
  const { toast, confirm } = usePortalUI();
  return async (id, title) => {
    const ok = await confirm({
      title: 'Delete this homework?',
      body: `“${title}” is removed for every student and group, with their answers and marks on it. This can't be undone.`,
      confirmLabel: 'Delete'
    });
    if (!ok) return;
    try {
      await api.del(`${API_ENDPOINTS.ASSIGNMENTS}/${id}`);
      toast('Homework deleted');
      announceChange('assignment');
      done?.();
    } catch (err) {
      toast(err?.message || "Couldn't delete it. Please try again.");
    }
  };
}
