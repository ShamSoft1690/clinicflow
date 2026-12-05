/* ClinicFlow Master: scope the account list to the clinic currently opened. */
(() => {
  const originalLoadUsers = loadU;
  let scopedClinicId = '';
  let scopedAccountIds = new Set();

  loadU = async function (uid) {
    await originalLoadUsers(uid);

    const clinicId = ME?.role === 'master' ? AC() : '';
    if (!clinicId) {
      scopedClinicId = '';
      scopedAccountIds = new Set();
      return;
    }

    const { data, error } = await sb
      .from('profiles')
      .select('id')
      .eq('clinic', clinicId);

    if (error) {
      scopedClinicId = '';
      scopedAccountIds = new Set();
      throw error;
    }

    scopedClinicId = clinicId;
    scopedAccountIds = new Set((data || []).map(profile => profile.id));
  };

  const originalClinicsBox = clinicsBox;
  clinicsBox = function () {
    if (ME?.role !== 'master' || !AC()) {
      return originalClinicsBox();
    }

    const selectedClinicId = AC();
    const allUsers = S.users;
    S.users = scopedClinicId === selectedClinicId
      ? allUsers.filter(user => scopedAccountIds.has(user.id))
      : [];

    try {
      return originalClinicsBox();
    } finally {
      S.users = allUsers;
    }
  };
})();
