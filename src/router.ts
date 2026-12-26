import { createRouter, createWebHistory } from 'vue-router'

import { appRuntimeConfig } from './app/runtime/config'
import ProjectsView from './views/ProjectsView.vue'
import WorkspaceView from './views/WorkspaceView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      // `?test` and `?recent-files` boot straight into the editor, as automation expects.
      component:
        appRuntimeConfig.test || appRuntimeConfig.recentFiles ? WorkspaceView : ProjectsView
    },
    { path: '/demo', component: WorkspaceView, meta: { demo: true } },
    { path: '/editor', component: WorkspaceView },
    { path: '/share/:roomId', component: WorkspaceView },
    { path: '/project/:id', component: WorkspaceView, meta: { projectWorkspace: true } },
    // Former account, landing and storage pages all lead to the project list.
    { path: '/:legacy(.*)*', redirect: '/' }
  ]
})

export default router
