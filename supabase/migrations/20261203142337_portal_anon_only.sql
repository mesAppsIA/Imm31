-- Le portail n'est appelé qu'avec le rôle anonyme : on retire l'accès aux utilisateurs connectés
revoke execute on function public.portal_situation(text, text) from authenticated;
